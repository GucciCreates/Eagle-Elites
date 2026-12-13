'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Alert, Field, SubmitButton } from '@/components/auth/form-ui';
import OnboardingShell from '@/components/onboarding/onboarding-shell';
import FilePicker from '@/components/onboarding/file-picker';
import SeatSummary from '@/components/onboarding/seat-summary';
import { GroupTitle, Segmented, SelectRow, SwitchCard, TimeChips, cardClass } from '@/components/onboarding/fields';
import Icon from '@/components/ui/icons';
import { normalizePkPhone } from '@/lib/phone';
import { fetchTimeOptionsForGroup, type TimeOption } from '@/lib/time-options';
import { AC_SURCHARGE, amountDue, formatPkr } from '@/lib/onboarding/pricing';
import { allowedTime, campusForRoute, onlyDepartment, routeForCampus } from '@/lib/onboarding/campus-choice';
import { routesToCampus } from '@/lib/public/campus-routes';
import { seatBadge } from '@/lib/public/seats';
import { canSaveDrafts, clearDraft, loadDraft, useSaveDraft } from '@/lib/onboarding/draft';
import { friendlyOnboardingError } from '@/lib/onboarding/errors';
import { findRejectionReason } from '@/lib/onboarding/rejection-reasons';
import { uploadPath } from '@/lib/upload/compress';
import { clearPickedRoute, loadPickedRoute, phoneForField } from '@/lib/onboarding/picked-route';
import { RIDE_AGREEMENT_VERSION, rideRules } from '@/lib/ride-agreement';
import { DEFAULT_OPERATIONS_SETTINGS, fetchOperationsSettings, formatClock, type OperationsSettings } from '@/lib/settings/operations';

type DepartureGroup = {
  id: string;
  university: string;
  department: string;
  description: string | null;
};
type Route = { id: string; name: string; price: number };
type PickupPoint = { id: string; route_id: string | null; name: string };
type Availability = {
  route_id: string;
  seat_capacity: number | null;
  seats_left: number | null;
};

type Form = {
  userType: 'student' | 'faculty';
  university: string;
  departmentId: string;
  idNumber: string;
  phone: string;
  whatsappOptIn: boolean;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  routeId: string;
  wantsAc: boolean;
  pickupPointId: string;
  pickupArea: string;
  pickupOther: string;
  preferredMorning: string;
  preferredEvening: string;
};

const EMPTY: Form = {
  userType: 'student',
  university: '',
  departmentId: '',
  idNumber: '',
  phone: '',
  whatsappOptIn: true,
  guardianName: '',
  guardianPhone: '',
  guardianRelation: '',
  routeId: '',
  wantsAc: false,
  pickupPointId: '',
  pickupArea: '',
  pickupOther: '',
  preferredMorning: '',
  preferredEvening: '',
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
  const [existingIdCard, setExistingIdCard] = useState<string | null>(null);
  const [idCardFile, setIdCardFile] = useState<File | null>(null);

  const [groups, setGroups] = useState<DepartureGroup[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [points, setPoints] = useState<PickupPoint[]>([]);
  const [zones, setZones] = useState<string[]>([]);
  const [availability, setAvailability] = useState<
    Record<string, Availability>
  >({});
  const [timeOptions, setTimeOptions] = useState<{
    arrival: TimeOption[];
    departure: TimeOption[];
  }>({ arrival: [], departure: [] });

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  useSaveDraft(userId ? `profile:${userId}` : null, { form, stage }, ready);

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
          .select('id, route_id, name')
          .order('name'),
        supabase
          .from('pickup_zones')
          .select('name')
          .eq('active', true)
          .order('sort_order'),
        supabase.rpc('route_availability'),
      ]);

      const queryError =
        profileError ?? groupError ?? routeError ?? pointError ?? zoneError ?? availabilityError;
      if (queryError) throw queryError;

      if (
        profile &&
        ['pending', 'active'].includes(profile.status) &&
        profile.applied_at
      ) {
        router.push(
          profile.status === 'active' ? '/dashboard' : '/onboarding/pending',
        );
        return;
      }

      const groupList = (groupRows ?? []) as DepartureGroup[];
      setGroups(groupList);
      setRoutes((routeRows ?? []) as Route[]);
      setPoints((pointRows ?? []) as PickupPoint[]);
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
          idNumber: profile.cnic_last4 ?? '',
          phone: phoneForField(profile.phone),
          whatsappOptIn: profile.whatsapp_opt_in ?? true,
          guardianName: profile.guardian_name ?? '',
          guardianPhone: phoneForField(profile.guardian_phone),
          guardianRelation: profile.guardian_relation ?? '',
          routeId: profile.requested_route_id ?? '',
          wantsAc: Boolean(profile.wants_ac),
          pickupPointId: profile.pickup_point_id ?? '',
          pickupArea: profile.pickup_area ?? '',
          preferredMorning: profile.preferred_morning?.slice(0, 5) ?? '',
          preferredEvening: profile.preferred_evening?.slice(0, 5) ?? '',
        };
        if (profile.status === 'rejected')
          setRejection({
            reason: profile.rejected_reason,
            code: profile.rejection_code,
          });
        setExistingIdCard(profile.student_id_card_path ?? null);
      }
      const draft = loadDraft<{ form: Form; stage: 'details' | 'route' }>(
        `profile:${uid}`,
      );
      if (draft?.form) next = { ...next, ...draft.form };
      if (draft?.stage) setStage(draft.stage);
      // Start with the route they picked on the landing page, if any.
      const picked = loadPickedRoute();
      if (!next.routeId && picked && (routeRows ?? []).some((r: { id: string }) => r.id === picked.routeId)) {
        next = { ...next, routeId: picked.routeId, wantsAc: picked.wantsAc };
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

  useEffect(() => {
    void fetchTimeOptionsForGroup(supabase, form.departmentId || null).then(
      setTimeOptions,
    );
  }, [supabase, form.departmentId]);

  const universities = useMemo(
    () => Array.from(new Set(groups.map((g) => g.university))),
    [groups],
  );
  const departments = groups.filter((g) => g.university === form.university);
  const route = routes.find((r) => r.id === form.routeId) ?? null;
  const routePoints = points.filter((p) => p.route_id === form.routeId);
  const isStudent = form.userType === 'student';
  const campusRoutes = form.university ? routesToCampus(form.university, routes) : [];
  const otherRoutes = routes.filter((r) => !campusRoutes.includes(r));
  const samePrice = routes.every((r) => r.price === routes[0].price);
  const seatsLeft = route ? (availability[route.id]?.seats_left ?? null) : null;
  const morning = allowedTime(form.preferredMorning, timeOptions.arrival);
  const evening = allowedTime(form.preferredEvening, timeOptions.departure);
  const pickup =
    routePoints.find((p) => p.id === form.pickupPointId)?.name ??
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

  const validateDetails = (): Errors => {
    const e: Errors = {};
    const id = form.idNumber.trim();
    if (id.length < 3)
      e.idNumber = isStudent
        ? 'Enter your enrolment number as shown on your student card.'
        : 'Enter your employee or faculty code.';
    else if (!/^[A-Za-z0-9\-/ ]+$/.test(id))
      e.idNumber = 'Use only letters, numbers, dashes or slashes.';
    if (!normalizePkPhone(form.phone))
      e.phone = 'Enter a Pakistani mobile number, e.g. 0300 1234567.';
    if (form.guardianPhone && !normalizePkPhone(form.guardianPhone))
      e.guardianPhone = 'Enter a valid number, e.g. 0300 1234567.';
    if (form.guardianPhone && !form.guardianName.trim())
      e.guardianName = 'Add the parent or guardian’s name.';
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
  const rules = rideRules({ waitMinutes: ops.wait_minutes, cutoff: formatClock(ops.skip_cutoff), feeDueDay: ops.fee_due_day });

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
      let idCardPath = existingIdCard;
      if (idCardFile) {
        const path = uploadPath(userId, 'student-id', idCardFile);
        const { error: uploadError } = await supabase.storage
          .from('payment-proofs')
          .upload(path, idCardFile, { contentType: idCardFile.type });
        if (uploadError) throw uploadError;
        idCardPath = path;
      }
      const group = groups.find((g) => g.id === form.departmentId);
      const point = routePoints.find((p) => p.id === form.pickupPointId);
      const guardianPhone = normalizePkPhone(form.guardianPhone);
      const updates: Record<string, unknown> = {
        user_type: form.userType,
        institution: group?.university ?? '',
        departure_group_id: form.departmentId,
        cnic_last4: form.idNumber.trim(),
        phone: `+${normalizePkPhone(form.phone)}`,
        whatsapp_opt_in: form.whatsappOptIn,
        guardian_name: form.guardianName.trim() || null,
        guardian_phone: guardianPhone ? `+${guardianPhone}` : null,
        guardian_relation: form.guardianRelation || null,
        requested_route_id: form.routeId,
        wants_ac: form.wantsAc,
        pickup_point_id: point?.id ?? null,
        pickup_area:
          point?.name ??
          (form.pickupArea === 'Other'
            ? form.pickupOther.trim()
            : form.pickupArea),
        preferred_morning: morning || null,
        preferred_evening: evening || null,
        student_id_card_path: idCardPath,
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
      router.push('/onboarding/payment');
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
        <div className="grid gap-6 lg:grid-cols-[1.75fr_1fr]">
          <div className="h-96 animate-pulse rounded-2xl bg-zinc-900" />
          <div className="h-64 animate-pulse rounded-2xl bg-zinc-900" />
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
        {samePrice ? '' : ` · ${formatPkr(r.price)}`}
        {left != null && left <= 0 ? ' · Full' : ''}
      </option>
    );
  };

  return (
    <OnboardingShell
      current={2}
      name={name}
      eyebrow={rejection ? 'Fix and resubmit' : undefined}
      title="Route, timing & rider details"
      subtitle="Pick your daily ride first, then tell us who’s travelling."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] lg:items-start">
        <div className={cardClass}>
          <Segmented
            label="Parts of this step"
            value={stage}
            onChange={(next) => (next === 'details' ? goToDetails() : setStage('route'))}
            options={[
              { value: 'route', label: 'A. Route & timings' },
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
                    {routePoints.length > 0 ? (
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
                        {routePoints.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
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

              <SwitchCard
                checked={form.wantsAc}
                onChange={(value) => set('wantsAc', value)}
                icon={<Icon name="snow" size={24} />}
                title={<>Upgrade to an AC vehicle <span className="whitespace-nowrap">(+ {formatPkr(AC_SURCHARGE)} a month)</span></>}
                note="Air-conditioned ride, morning and evening."
              />

              <div>
                <GroupTitle>Times that suit you</GroupTitle>
                <div className="space-y-4">
                  <TimeChips id="preferredMorning" label="Morning pickup" value={form.preferredMorning} options={timeOptions.arrival} onChange={(v) => set('preferredMorning', v)} />
                  <TimeChips id="preferredEvening" label="Campus return" value={form.preferredEvening} options={timeOptions.departure} onChange={(v) => set('preferredEvening', v)} />
                </div>
                <p className="mt-3 text-[13.5px] leading-5 text-zinc-400">Optional. You can choose times for each day once you’re riding.</p>
              </div>

              <div>
                {route && (
                  <p className="mb-3 flex items-baseline justify-between gap-4 text-[15px] text-zinc-300 lg:hidden">
                    First payment <span className="ee-mono text-lg font-semibold text-white">{formatPkr(amountDue(route.price, form.wantsAc))}</span>
                  </p>
                )}
                <SubmitButton loading={false} loadingText="">
                  Continue to {isStudent ? 'student' : 'your'} <span className="max-sm:hidden">& guardian </span>details
                </SubmitButton>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  id="idNumber"
                  label={isStudent ? 'Enrolment number' : 'Employee / faculty code'}
                  value={form.idNumber}
                  onChange={(e) => set('idNumber', e.target.value)}
                  error={errors.idNumber}
                  autoComplete="off"
                  placeholder={isStudent ? 'e.g. 01-235678-001' : 'e.g. FAC-2024-045'}
                  hint={isStudent ? 'As printed on your student card.' : undefined}
                />
                <Field
                  id="phone"
                  label="Mobile number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(e) => set('phone', e.target.value)}
                  error={errors.phone}
                  placeholder="0300 1234567"
                />
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-[#0b1018] px-4 py-3.5 text-[14.5px] leading-6 text-zinc-300">
                <input type="checkbox" checked={form.whatsappOptIn} onChange={(e) => set('whatsappOptIn', e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-yellow-400" />
                <span>
                  Send me WhatsApp updates on this number (approval, fee reminders, holidays, vehicle changes). You can turn this off anytime.
                </span>
              </label>

              <fieldset className="border-t border-zinc-800 pt-5">
                <legend className="sr-only">Parent or guardian (recommended)</legend>
                <p aria-hidden="true" className="text-[15px] font-semibold text-white">
                  Parent or guardian <span className="font-normal text-zinc-400">(recommended)</span>
                </p>
                <p className="mb-4 mt-1 text-[13.5px] text-zinc-400">Only used to reach someone in an emergency or about the ride.</p>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    id="guardianName"
                    label="Name"
                    value={form.guardianName}
                    autoComplete="off"
                    onChange={(e) => set('guardianName', e.target.value)}
                    error={errors.guardianName}
                  />
                  <Field
                    id="guardianPhone"
                    label="Their mobile number"
                    type="tel"
                    inputMode="tel"
                    autoComplete="off"
                    value={form.guardianPhone}
                    onChange={(e) => set('guardianPhone', e.target.value)}
                    error={errors.guardianPhone}
                    placeholder="0300 1234567"
                  />
                </div>
                <div className="mt-5">
                  <SelectRow id="guardianRelation" label="Relation" value={form.guardianRelation} onChange={(value) => set('guardianRelation', value)}>
                    <option value="">Select…</option>
                    {['Father', 'Mother', 'Guardian', 'Sibling', 'Spouse', 'Other'].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </SelectRow>
                </div>
              </fieldset>

              {isStudent && (
                <div className="border-t border-zinc-800 pt-5">
                  <FilePicker
                    label="Student ID card (optional)"
                    file={idCardFile}
                    onChange={setIdCardFile}
                    onError={setError}
                    existingLabel={existingIdCard ? 'uploaded' : null}
                    hint="Speeds up verification. Stored privately; only our admin team can see it."
                  />
                </div>
              )}

              <div className={`rounded-xl border ${errors.agreement ? 'border-red-400/60' : 'border-zinc-800'} bg-[#0b1018]`}>
                <details className="group [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-[15px] font-medium text-zinc-200">
                    Read the ride rules
                    <Icon name="plus" size={18} className="text-yellow-300 transition-transform group-open:rotate-45" />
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
                  <SubmitButton loading={loading} loadingText="Saving…">Continue to payment</SubmitButton>
                </div>
              </div>
            </form>
          )}
        </div>

        <SeatSummary route={route} wantsAc={form.wantsAc} pickup={pickup} morning={morning} evening={evening} full={seatsLeft === 0} saved={canSave && Boolean(userId)} />
      </div>
    </OnboardingShell>
  );
}
