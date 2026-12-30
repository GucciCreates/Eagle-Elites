'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Alert, Field, SubmitButton } from '@/components/auth/form-ui';
import OnboardingShell from '@/components/onboarding/onboarding-shell';
import SeatSummary from '@/components/onboarding/seat-summary';
import { GroupTitle, Segmented, SelectRow, cardClass } from '@/components/onboarding/fields';
import Icon from '@/components/ui/icons';
import { normalizePkPhone } from '@/lib/phone';
import { RELATIONS, formatCnic, normalizeCnic, relationPossessive } from '@/lib/cnic';
import { campusForRoute, onlyDepartment, routeForCampus } from '@/lib/onboarding/campus-choice';
import { routesToCampus } from '@/lib/public/campus-routes';
import { seatBadge } from '@/lib/public/seats';
import { canSaveDrafts, clearDraft, loadDraft, useSaveDraft } from '@/lib/onboarding/draft';
import { getPostLoginPath } from '@/lib/auth/post-login-path';
import { friendlyOnboardingError } from '@/lib/onboarding/errors';
import { findRejectionReason } from '@/lib/onboarding/rejection-reasons';
import { clearPickedRoute, loadPickedRoute, phoneForField } from '@/lib/onboarding/picked-route';
import { RIDE_AGREEMENT_VERSION, rideRules } from '@/lib/ride-agreement';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings, type OperationsSettings } from '@/lib/settings/operations';
import StopOptions from '@/components/stop-options';
import { useStopChoice } from '@/lib/student/use-stop-choice';
import { stopLabel } from '@/lib/stops';
import { fetchSectorLinks, NO_LINKS, placeOf, stopsFor, type SectorLinks } from '@/lib/sectors';
import { formatPkr, RESERVE_FEE } from '@/lib/onboarding/pricing';

type DepartureGroup = {
  id: string;
  university: string;
  department: string;
  description: string | null;
};
type Route = { id: string; name: string; price: number };
type PickupPoint = { id: string; route_id: string | null; name: string; active?: boolean; home_route_id?: string | null; route_position?: number | null; subsector?: string | null };
type Availability = {
  route_id: string;
  seat_capacity: number | null;
  seats_left: number | null;
};

type Form = {
  userType: 'student' | 'faculty';
  university: string;
  departmentId: string;
  cnic: string;
  gender: '' | 'female' | 'male';
  phone: string;
  whatsappOptIn: boolean;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  routeId: string;
  pickupPointId: string;
  pickupArea: string;
  pickupOther: string;
};

const EMPTY: Form = {
  userType: 'student',
  university: '',
  departmentId: '',
  cnic: '',
  gender: '',
  phone: '',
  whatsappOptIn: true,
  guardianName: '',
  guardianPhone: '',
  guardianRelation: 'Father',
  routeId: '',
  pickupPointId: '',
  pickupArea: '',
  pickupOther: '',
};

type Errors = Partial<Record<keyof Form | 'agreement', string>>;

/** Puts the cursor on the first field that needs fixing, once its message is on screen. */
function focusFirstError() {
  window.requestAnimationFrame(() => document.querySelector<HTMLElement>('main [aria-invalid="true"]')?.focus());
}

export default function OnboardingProfile() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [userId, setUserId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [canSave] = useState(canSaveDrafts);
  const [stage, setStage] = useState<'details' | 'route'>('route');
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [rejection, setRejection] = useState<{
    reason: string | null;
    code: string | null;
  } | null>(null);

  const [groups, setGroups] = useState<DepartureGroup[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [points, setPoints] = useState<PickupPoint[]>([]);
  const [links, setLinks] = useState<SectorLinks>(NO_LINKS);
  const [zones, setZones] = useState<string[]>([]);
  const [availability, setAvailability] = useState<
    Record<string, Availability>
  >({});
  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  // The CNIC number is never kept on the device.
  useSaveDraft(userId ? `profile:${userId}` : null, { form: { ...form, cnic: undefined }, stage }, ready);

  useEffect(() => {
    const init = async () => {
      try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.push('/auth/login');
        return;
      }
      const uid = session.user.id;
      const [
        { data: profile, error: profileError },
        { data: groupRows, error: groupError },
        { data: routeRows, error: routeError },
        { data: pointRows, error: pointError },
        { data: zoneRows, error: zoneError },
        { data: availRows, error: availabilityError },
        { data: cnicRow, error: cnicError },
        sectorLinks,
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
        supabase
          .from('departure_groups')
          .select('*')
          .eq('active', true)
          .order('university'),
        supabase.from('routes').select('id, name, price').order('price'),
        supabase
          .from('pickup_points')
          .select('*')
          .order('name'),
        supabase
          .from('pickup_zones')
          .select('name')
          .eq('active', true)
          .order('sort_order'),
        supabase.rpc('route_availability'),
        supabase.from('student_cnics').select('cnic').eq('student_id', uid).maybeSingle(),
        fetchSectorLinks(supabase),
      ]);

      const queryError =
        profileError ?? groupError ?? routeError ?? pointError ?? zoneError ?? availabilityError ?? cnicError;
      if (queryError) throw queryError;

      if (
        profile &&
        (profile.status === 'active' || (profile.status === 'pending' && profile.applied_at))
      ) {
        router.push(getPostLoginPath(profile.status as string));
        return;
      }

      const groupList = (groupRows ?? []) as DepartureGroup[];
      setGroups(groupList);
      setRoutes((routeRows ?? []) as Route[]);
      setPoints((pointRows ?? []) as PickupPoint[]);
      setLinks(sectorLinks);
      setZones(
        zoneRows?.length
          ? zoneRows.map((z: { name: string }) => z.name)
          : [
              'B-17',
              'D-17',
              'E-11',
              'F-10',
              'F-11',
              'G-11',
              'G-13',
              'I-8',
              'I-10',
              'Bahria Town',
              'Rawalpindi Saddar',
              'Rawalpindi Cantt',
            ],
      );
      setAvailability(
        Object.fromEntries(
          ((availRows ?? []) as Availability[]).map((a) => [a.route_id, a]),
        ),
      );

      // Prefill from the saved profile (fix-and-resubmit), then the local draft.
      let next: Form = { ...EMPTY };
      if (profile) {
        setName(profile.full_name ?? '');
        const group = groupList.find(
          (g) => g.id === profile.departure_group_id,
        );
        next = {
          ...next,
          userType: profile.user_type === 'faculty' ? 'faculty' : 'student',
          university: group?.university ?? '',
          departmentId: profile.departure_group_id ?? '',
          cnic: (cnicRow as { cnic: string } | null)?.cnic ?? '',
          gender: profile.gender ?? '',
          phone: phoneForField(profile.phone),
          whatsappOptIn: profile.whatsapp_opt_in ?? true,
          guardianName: profile.guardian_name ?? '',
          guardianPhone: phoneForField(profile.guardian_phone),
          guardianRelation: profile.guardian_relation || 'Father',
          routeId: profile.requested_route_id ?? '',
          pickupPointId: profile.pickup_point_id ?? '',
          pickupArea: profile.pickup_area ?? '',
        };
        if (profile.status === 'rejected')
          setRejection({
            reason: profile.rejected_reason,
            code: profile.rejection_code,
          });
      }
      const draft = loadDraft<{ form: Form; stage: 'details' | 'route' }>(
        `profile:${uid}`,
      );
      if (draft?.form) next = { ...next, ...draft.form, cnic: next.cnic };
      if (draft?.stage) setStage(draft.stage);
      // Start with the route they picked on the landing page, if any.
      const picked = loadPickedRoute();
      if (!next.routeId && picked && (routeRows ?? []).some((r: { id: string }) => r.id === picked.routeId)) {
        next = { ...next, routeId: picked.routeId };
        // And the stop they picked on the corridor map: one of the route's own, or a pickup area.
        const point = stopsFor(picked.routeId, (pointRows ?? []) as PickupPoint[], sectorLinks).find((p) => p.name.trim() === picked.stop);
        if (point) next = { ...next, pickupPointId: point.id };
        else if ((zoneRows ?? []).some((z: { name: string }) => z.name.trim() === picked.stop)) next = { ...next, pickupArea: picked.stop ?? '' };
      }
      // Fill in what there is only one answer to: the route's campus, the campus's department.
      const chosen = ((routeRows ?? []) as Route[]).find((r) => r.id === next.routeId);
      if (!next.university && chosen) {
        next = { ...next, university: campusForRoute(chosen, Array.from(new Set(groupList.map((g) => g.university)))) };
      }
      if (next.university && !next.departmentId) {
        next = { ...next, departmentId: onlyDepartment(next.university, groupList) };
      }
      setForm(next);
      setUserId(uid);
      setReady(true);
      } catch (err) {
        setLoadError(
          friendlyOnboardingError(
            err,
            'We couldn’t load your application details. Please try again.',
          ),
        );
        setReady(true);
      }
    };
    void init();
  }, [router, supabase]);

  const universities = useMemo(
    () => Array.from(new Set(groups.map((g) => g.university))),
    [groups],
  );
  const departments = groups.filter((g) => g.university === form.university);
  const route = routes.find((r) => r.id === form.routeId) ?? null;
  const routePoints = stopsFor(form.routeId, points, links).map((p) => ({ ...p, ...placeOf(p, links) }));
  const choice = useStopChoice(routePoints, form.pickupPointId, (id) => {
    set('pickupPointId', id);
    set('pickupArea', '');
  });
  const isStudent = form.userType === 'student';
  const campusRoutes = form.university ? routesToCampus(form.university, routes) : [];
  const otherRoutes = routes.filter((r) => !campusRoutes.includes(r));
  const seatsLeft = route ? (availability[route.id]?.seats_left ?? null) : null;
  const pickup =
    routePoints.filter((p) => p.id === form.pickupPointId).map(stopLabel)[0] ??
    (routePoints.length ? '' : form.pickupArea === 'Other' ? form.pickupOther.trim() : form.pickupArea);

  const chooseRoute = (routeId: string) => {
    const picked = routes.find((r) => r.id === routeId);
    const university = form.university || (picked ? campusForRoute(picked, universities) : '');
    setForm((prev) => ({
      ...prev,
      routeId,
      pickupPointId: '',
      university,
      departmentId: prev.departmentId || onlyDepartment(university, groups),
    }));
    setErrors((prev) => ({ ...prev, routeId: undefined, pickupArea: undefined, university: undefined, departmentId: undefined }));
  };

  const chooseCampus = (university: string) => {
    const routeId = university ? routeForCampus(university, form.routeId, routes) : form.routeId;
    setForm((prev) => ({
      ...prev,
      university,
      departmentId: onlyDepartment(university, groups),
      routeId,
      pickupPointId: routeId === prev.routeId ? prev.pickupPointId : '',
    }));
    setErrors((prev) => ({ ...prev, university: undefined, departmentId: undefined, routeId: undefined }));
  };

  const relation = relationPossessive(form.guardianRelation);

  const validateDetails = (): Errors => {
    const e: Errors = {};
    if (!normalizeCnic(form.cnic)) e.cnic = 'Enter all 13 digits of your CNIC or B-Form number.';
    const phone = normalizePkPhone(form.phone);
    if (!phone) e.phone = 'Enter a Pakistani mobile number, e.g. 0300 1234567.';
    if (!form.gender) e.gender = 'Choose Female or Male.';
    if (form.guardianName.trim().length < 3) e.guardianName = `Enter your ${relation.toLowerCase()} full name.`;
    const guardianPhone = normalizePkPhone(form.guardianPhone);
    if (!guardianPhone) e.guardianPhone = 'Enter a valid number, e.g. 0300 1234567.';
    else if (guardianPhone === phone) e.guardianPhone = `This is your own number. Enter your ${relation.toLowerCase()} number.`;
    return e;
  };

  const validateRoute = (): Errors => {
    const e: Errors = {};
    if (!form.university) e.university = 'Choose your campus.';
    else if (!form.departmentId) e.departmentId = 'Choose your department or program.';
    if (!form.routeId) e.routeId = 'Choose a route.';
    if (routePoints.length > 0 ? !form.pickupPointId : !form.pickupArea)
      e.pickupArea = 'Choose where we should pick you up.';
    if (
      !routePoints.length &&
      form.pickupArea === 'Other' &&
      form.pickupOther.trim().length < 3
    )
      e.pickupOther = 'Tell us your area or nearest landmark.';
    return e;
  };

  const goToDetails = (event?: React.FormEvent) => {
    event?.preventDefault();
    setError('');
    const e = validateRoute();
    setErrors(e);
    if (Object.keys(e).length) {
      setError('Please fix the highlighted fields.');
      focusFirstError();
      return;
    }
    setStage('details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [agreed, setAgreed] = useState(false);
  const [ops, setOps] = useState<OperationsSettings>(DEFAULT_OPERATIONS_SETTINGS);
  useEffect(() => {
    void fetchOperationsSettings(supabase).then((value) => {
      if (value) setOps(value);
    });
  }, [supabase]);
  const rules = rideRules({ waitMinutes: ops.wait_minutes, graceDays: ops.fee_grace_days });

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const e: Errors = { ...validateDetails(), ...validateRoute() };
    if (!agreed) e.agreement = 'Please read and accept the ride rules.';
    setErrors(e);
    if (Object.keys(e).length) {
      if (Object.keys(validateRoute()).length) setStage('route');
      setError('Please fix the highlighted fields.');
      focusFirstError();
      return;
    }
    if (!userId) return;
    setLoading(true);
    try {
      // First, so a CNIC that already has an account stops here, before anything is sent.
      const { error: cnicError } = await supabase.rpc('save_cnic', { p_cnic: form.cnic });
      if (cnicError?.code === '23505') {
        setErrors({ cnic: cnicError.message });
        focusFirstError();
        return;
      }
      if (cnicError) throw cnicError;
      const group = groups.find((g) => g.id === form.departmentId);
      const point = routePoints.find((p) => p.id === form.pickupPointId);
      const guardianPhone = normalizePkPhone(form.guardianPhone);
      const updates: Record<string, unknown> = {
        user_type: form.userType,
        institution: group?.university ?? '',
        departure_group_id: form.departmentId,
        gender: form.gender,
        phone: `+${normalizePkPhone(form.phone)}`,
        whatsapp_opt_in: form.whatsappOptIn,
        guardian_name: form.guardianName.trim(),
        guardian_phone: `+${guardianPhone}`,
        guardian_relation: form.guardianRelation,
        requested_route_id: form.routeId,
        wants_ac: false,
        pickup_point_id: point?.id ?? null,
        pickup_area:
          (point && stopLabel(point)) ??
          (form.pickupArea === 'Other'
            ? form.pickupOther.trim()
            : form.pickupArea),
        // Asked on this form until Dec 2026; times now come after approval.
        preferred_morning: null,
        preferred_evening: null,
        status: 'payment_pending',
      };
      const { error: updateError } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', userId);
      if (updateError) throw updateError;
      // Record the accepted rules. Not fatal: the app asks again if missing.
      await supabase.from('ride_agreements').upsert({ student_id: userId, version: RIDE_AGREEMENT_VERSION }, { onConflict: 'student_id,version', ignoreDuplicates: true });
      clearDraft(`profile:${userId}`);
      clearPickedRoute();
      router.push('/onboarding/photos');
    } catch (err) {
      setError(
        friendlyOnboardingError(
          err,
          'We couldn’t save your profile. Please try again.',
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  if (!ready) {
    return (
      <OnboardingShell current={2} title="Loading your application…">
        <div aria-hidden="true" className="grid gap-6 lg:grid-cols-[1.75fr_1fr] lg:items-start">
          <div className="ee-sk-card space-y-6 p-5 sm:p-6">
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--p-line)] bg-[var(--p-inset)] p-1">
              <span className="ee-sk-line !h-10 w-full !rounded-lg" />
              <span className="ee-sk-line !h-10 w-full !rounded-lg opacity-50" />
            </div>
            <div className="space-y-2.5">
              <span className="ee-sk-line w-28" />
              <span className="ee-sk-line !h-12 w-full !rounded-xl" />
            </div>
            <div className="space-y-2.5">
              <span className="ee-sk-line w-36" />
              <span className="ee-sk-line !h-12 w-full !rounded-xl" />
            </div>
            <div className="space-y-2.5">
              <span className="ee-sk-line w-32" />
              <span className="ee-sk-line !h-12 w-full !rounded-xl" />
            </div>
            <span className="ee-sk-line !h-12 w-full !rounded-xl" />
          </div>
          <div className="ee-sk-card space-y-4 p-5 sm:p-6">
            <span className="ee-sk-line w-28" />
            <span className="ee-sk-line !h-7 w-2/3" />
            <div className="space-y-3 border-t border-[var(--p-line)] pt-4">
              <div className="flex justify-between gap-4"><span className="ee-sk-line w-20" /><span className="ee-sk-line w-24" /></div>
              <div className="flex justify-between gap-4"><span className="ee-sk-line w-24" /><span className="ee-sk-line w-20" /></div>
              <div className="flex justify-between gap-4"><span className="ee-sk-line w-16" /><span className="ee-sk-line w-28" /></div>
            </div>
          </div>
        </div>
      </OnboardingShell>
    );
  }

  if (loadError) {
    return (
      <OnboardingShell current={2} title="We couldn’t load your application">
        <div className="max-w-xl">
          <Alert tone="error">{loadError}</Alert>
          <button type="button" onClick={() => window.location.reload()} className="ee-btn ee-btn-primary">
            Try again
          </button>
        </div>
      </OnboardingShell>
    );
  }

  const rejectionInfo = rejection ? findRejectionReason(rejection.code) : null;
  const routeOption = (r: Route) => {
    const left = availability[r.id]?.seats_left;
    return (
      <option key={r.id} value={r.id}>
        {r.name}
        {left != null && left <= 0 ? ' · Full' : ''}
      </option>
    );
  };

  const answers = [form.university, form.routeId, form.pickupPointId || form.pickupArea, normalizeCnic(form.cnic), form.phone, form.gender, form.guardianName, form.guardianPhone, agreed];

  return (
    <OnboardingShell
      current={2}
      part={answers.filter(Boolean).length / answers.length}
      name={name}
      eyebrow={rejection ? 'Fix and resubmit' : undefined}
      title="Route & rider details"
      subtitle="Pick your daily ride first, then tell us who’s travelling."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] lg:items-start">
        <div className={cardClass}>
          <Segmented
            label="Parts of this step"
            value={stage}
            onChange={(next) => (next === 'details' ? goToDetails() : setStage('route'))}
            options={[
              { value: 'route', label: 'A. Route & stop' },
              { value: 'details', label: <>B. {isStudent ? 'Student' : 'Your'} <span className="max-sm:hidden">& guardian </span>details</> },
            ]}
          />
          <div className="mt-5">
            {rejection && (
              <Alert tone="info">
                <strong>Your application needs a change.</strong> {rejection.reason || rejectionInfo?.message}
                {rejectionInfo?.fix && <span className="mt-1 block text-yellow-200">{rejectionInfo.fix}</span>}
                <span className="mt-1 block text-yellow-200/80">Your previous answers are filled in below.</span>
              </Alert>
            )}
            {error && <Alert tone="error">{error}</Alert>}
          </div>

          {stage === 'route' ? (
            <form onSubmit={goToDetails} noValidate className="space-y-7">
              <div>
                <GroupTitle>I’m travelling as</GroupTitle>
                <Segmented
                  label="Rider type"
                  value={form.userType}
                  onChange={(type) => set('userType', type)}
                  options={[
                    { value: 'student', label: 'Student' },
                    { value: 'faculty', label: 'Faculty / Staff' },
                  ]}
                />
              </div>

              <div>
                <GroupTitle>Campus and route</GroupTitle>
                {routes.length === 0 || universities.length === 0 ? (
                  <Alert tone="info">Routes are being updated. Please message us on WhatsApp.</Alert>
                ) : (
                  <div className="space-y-4">
                    <SelectRow id="university" label="Campus" value={form.university} onChange={chooseCampus} error={errors.university}>
                      <option value="">Select your campus…</option>
                      {universities.map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </SelectRow>
                    {departments.length > 1 && (
                      <SelectRow id="department" label="Department" value={form.departmentId} onChange={(id) => set('departmentId', id)} error={errors.departmentId}>
                        <option value="">Select your program…</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>{d.department}</option>
                        ))}
                      </SelectRow>
                    )}
                    <SelectRow id="route" label="Route" value={form.routeId} onChange={chooseRoute} error={errors.routeId} badge={seatBadge(seatsLeft)}>
                      <option value="">Select your route…</option>
                      {campusRoutes.length ? (
                        <>
                          <optgroup label={`To ${form.university}`}>{campusRoutes.map(routeOption)}</optgroup>
                          {otherRoutes.length > 0 && <optgroup label="Other routes">{otherRoutes.map(routeOption)}</optgroup>}
                        </>
                      ) : (
                        routes.map(routeOption)
                      )}
                    </SelectRow>
                    {choice ? (
                      <>
                        <SelectRow id="area" label="Area you live in" value={choice.area} onChange={choice.pickArea} error={choice.area ? undefined : errors.pickupArea}>
                          <option value="">Select your area…</option>
                          {choice.areas.map((area) => <option key={area.name} value={area.name}>{area.name}</option>)}
                        </SelectRow>
                        <SelectRow id="subsector" label="Subsector" value={choice.subsector} onChange={choice.pickSubsector} error={choice.area && !choice.subsector ? errors.pickupArea : undefined} disabled={!choice.area}>
                          <option value="">{choice.area ? 'Select your subsector…' : 'Choose an area first'}</option>
                          {choice.subsectors.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                        </SelectRow>
                        {choice.stops.length > 0 && (
                          <SelectRow id="pickup" label="Pickup stop" value={form.pickupPointId} onChange={(id) => set('pickupPointId', id)} error={errors.pickupArea}>
                            <option value="">Select your stop…</option>
                            {choice.stops.map((stop) => <option key={stop.id} value={stop.id}>{stop.name}</option>)}
                          </SelectRow>
                        )}
                      </>
                    ) : routePoints.length > 0 ? (
                      <SelectRow
                        id="pickup"
                        label="Pickup area"
                        value={form.pickupPointId}
                        onChange={(id) => {
                          set('pickupPointId', id);
                          set('pickupArea', '');
                        }}
                        error={errors.pickupArea}
                      >
                        <option value="">Select a stop on this route…</option>
                        <StopOptions stops={routePoints} />
                      </SelectRow>
                    ) : (
                      <SelectRow id="pickup" label="Pickup area" value={form.pickupArea} onChange={(area) => set('pickupArea', area)} error={errors.pickupArea} disabled={!form.routeId}>
                        <option value="">{form.routeId ? 'Select your area…' : 'Choose a route first'}</option>
                        {[...zones, 'Other'].map((z) => (
                          <option key={z} value={z}>{z}</option>
                        ))}
                      </SelectRow>
                    )}
                    {!routePoints.length && form.pickupArea === 'Other' && (
                      <Field
                        id="pickupOther"
                        label="Your area or nearest landmark"
                        value={form.pickupOther}
                        onChange={(e) => set('pickupOther', e.target.value)}
                        error={errors.pickupOther}
                      />
                    )}
                  </div>
                )}
              </div>

              <p className="flex items-start gap-2.5 text-[14.5px] leading-6 text-zinc-300">
                <Icon name="clock" size={19} className="mt-0.5 shrink-0 text-yellow-300" />
                Your pickup and return times are set after the office approves you.
              </p>

              <div>
                <SubmitButton loading={false} loadingText="">
                  Continue to {isStudent ? 'student' : 'your'} <span className="max-sm:hidden">& guardian </span>details
                </SubmitButton>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  id="cnic"
                  label="Your CNIC number"
                  inputMode="numeric"
                  autoComplete="off"
                  value={form.cnic}
                  onChange={(e) => set('cnic', formatCnic(e.target.value))}
                  error={errors.cnic}
                  valid={!errors.cnic && Boolean(normalizeCnic(form.cnic))}
                  placeholder="61101-1234567-1"
                  hint="Under 18? Use your B-Form number."
                />
                <Field
                  id="phone"
                  label="Your mobile number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(e) => set('phone', e.target.value)}
                  error={errors.phone}
                  placeholder="0300 1234567"
                />
              </div>

              <div>
                <p className="mb-1.5 text-sm font-medium text-zinc-200">I am</p>
                <div role="radiogroup" aria-label="I am" aria-describedby={errors.gender ? 'gender-error' : undefined} className="grid grid-cols-2 gap-3">
                  {(['female', 'male'] as const).map((option, index) => (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={form.gender === option}
                      aria-invalid={errors.gender && index === 0 ? true : undefined}
                      onClick={() => set('gender', option)}
                      className={`min-h-12 rounded-xl border text-[15px] font-semibold transition ${form.gender === option ? 'border-yellow-600 bg-[var(--p-sun-soft)] text-white ring-[3px] ring-yellow-400/20' : `${errors.gender ? 'border-red-500/60' : 'border-[var(--p-line-strong)] hover:border-zinc-500'} bg-[var(--p-card)] text-zinc-200`}`}
                    >
                      {option === 'female' ? 'Female' : 'Male'}
                    </button>
                  ))}
                </div>
                {errors.gender ? <p id="gender-error" className="mt-1.5 text-[13px] text-red-300">{errors.gender}</p> : <p className="mt-1.5 text-[13px] text-zinc-400">Helps the driver with seating.</p>}
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-[var(--p-line-strong)] bg-[var(--p-card)] px-4 py-3.5 text-[14.5px] leading-6 text-zinc-300">
                <input type="checkbox" checked={form.whatsappOptIn} onChange={(e) => set('whatsappOptIn', e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-yellow-400" />
                <span>
                  Send me WhatsApp updates on this number (approval, fee reminders, holidays, vehicle changes). You can turn this off anytime.
                </span>
              </label>

              <fieldset className="border-t border-zinc-800 pt-5">
                <legend className="sr-only">Parent or guardian</legend>
                <p aria-hidden="true" className="text-[15px] font-semibold text-white">Parent or guardian</p>
                <p className="mb-4 mt-1 text-[13.5px] text-zinc-400">Only used to reach someone in an emergency or about the ride.</p>
                <SelectRow id="guardianRelation" label="Relation" value={form.guardianRelation} onChange={(value) => set('guardianRelation', value)}>
                  {RELATIONS.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </SelectRow>
                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                  <Field
                    id="guardianName"
                    label={`${relation} name`}
                    value={form.guardianName}
                    autoComplete="off"
                    onChange={(e) => set('guardianName', e.target.value)}
                    error={errors.guardianName}
                  />
                  <Field
                    id="guardianPhone"
                    label={`${relation} mobile number`}
                    type="tel"
                    inputMode="tel"
                    autoComplete="off"
                    value={form.guardianPhone}
                    onChange={(e) => set('guardianPhone', e.target.value)}
                    error={errors.guardianPhone}
                    placeholder="0300 1234567"
                  />
                </div>
              </fieldset>

              <div className={`rounded-xl border ${errors.agreement ? 'border-red-400/60' : 'border-[var(--p-line-strong)]'} bg-[var(--p-card)]`}>
                <details className="ee-fold group [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-[15px] font-medium text-zinc-200">
                    Read the ride rules
                    <Icon name="plus" size={18} className="text-zinc-400 transition-transform duration-300 ease-[var(--ease)] group-open:rotate-45" />
                  </summary>
                  <ol className="space-y-3 px-4 pb-4 text-[14.5px] leading-6 text-zinc-300">
                    {rules.map((rule, index) => (
                      <li key={rule.title}>
                        <span className="font-semibold text-white">{index + 1}. {rule.title}.</span> {rule.text}
                      </li>
                    ))}
                  </ol>
                </details>
                <label className="flex items-start gap-3 border-t border-zinc-800 px-4 py-3.5 text-[14.5px] leading-6 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={agreed}
                    aria-invalid={Boolean(errors.agreement)}
                    aria-describedby={errors.agreement ? 'agreement-error' : undefined}
                    onChange={(e) => {
                      setAgreed(e.target.checked);
                      setErrors((prev) => ({ ...prev, agreement: undefined }));
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-yellow-400"
                  />
                  <span>I have read the ride rules and agree to them.</span>
                </label>
                {errors.agreement && <p id="agreement-error" className="px-4 pb-3 text-sm text-red-300">{errors.agreement}</p>}
              </div>

              <div className="flex gap-3">
                <button type="button" onClick={() => setStage('route')} className="ee-btn ee-btn-secondary">Back</button>
                <div className="flex-1">
                  <SubmitButton loading={loading} loadingText="Saving…">Continue to CNIC photos</SubmitButton>
                </div>
              </div>
              <p className="text-center text-[13.5px] text-zinc-400">{formatPkr(RESERVE_FEE)} reserves your seat, and the office tells you how to pay it. Next: CNIC photos.</p>
            </form>
          )}
        </div>

        <SeatSummary route={route} pickup={pickup} full={seatsLeft === 0} saved={canSave && Boolean(userId)} />
      </div>
    </OnboardingShell>
  );
}
