'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import dynamic from 'next/dynamic';
import SectionLoading from '@/components/section-loading';
import { useToaster } from '@/components/ui/toast';
import { failText } from '@/lib/offline';
import { getPakistanDate } from '@/lib/date/pakistan';
import { FULL_SCORE, monthScore, scoreTone, WARN_BELOW, type Strike } from '@/lib/punctuality';
import RiderCard, { RiderAvatar, riderName } from '@/components/admin/rider-card';
import { Pill } from '@/components/admin/kit';
import { panel } from '@/components/admin/ui';
import Icon from '@/components/ui/icons';
import { uniqueOptions } from '@/lib/admin/unique-options';
import { feeState } from '@/lib/fees';
import { fetchMissedRiders } from '@/lib/ops/riding';
import type { Student, Route, DepartureGroup } from '@/components/admin/dashboard-types';
const ProofViewer = dynamic(() => import('@/components/admin/proof-viewer'), { loading: () => <SectionLoading variant="bar" /> });

/** Admin › People › Students: search, filter, edit riders and mark fees paid in bulk. */
export default function StudentsTab({ students, routes, departureGroups, universities, studentRouteFilter, setStudentRouteFilter, studentPage, setStudentPage, setStudents, onFees, logAdminActivity, vanOf, canSeeMoney, canSeeCnic, canEdit = true }: { students: Student[]; routes: Route[]; departureGroups: DepartureGroup[]; universities: string[]; studentRouteFilter: string; setStudentRouteFilter: (route: string) => void; studentPage: number; setStudentPage: React.Dispatch<React.SetStateAction<number>>; setStudents: React.Dispatch<React.SetStateAction<Student[]>>; /** Reads these students' fee dates again. */ onFees: (ids: string[]) => Promise<void>; logAdminActivity: (action: string, details: Record<string, unknown>) => Promise<void>; /** Today's van number for each rider who has one. */ vanOf: Map<string, string>; canSeeMoney: boolean; /** Operations staff and owners only. */ canSeeCnic: boolean; canEdit?: boolean }) {
  const [supabase] = useState(() => createClient());
  const say = useToaster();

  const [studentSearch, setStudentSearch] = useState('');
  const [studentFeeFilter, setStudentFeeFilter] = useState('all');
  const [studentUniversityFilter, setStudentUniversityFilter] = useState('all');
  const [studentDepartmentFilter, setStudentDepartmentFilter] = useState('all');
  const [studentPickupFilter, setStudentPickupFilter] = useState('all');
  const [studentSort, setStudentSort] = useState('name');
  const [studentSortDirection, setStudentSortDirection] = useState<'asc' | 'desc'>('asc');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [bulkUpdatingFees, setBulkUpdatingFees] = useState(false);
  const [openRider, setOpenRider] = useState<{ id: string; edit: boolean } | null>(null);
  const [moreFilters, setMoreFilters] = useState(false);
  const rider = students.find((student) => student.id === openRider?.id) ?? null;
  const closeRider = useCallback(() => setOpenRider(null), []);

  // This month's scores (only students who lost points), and receipts waiting to be checked, for the table.
  const [scores, setScores] = useState<Map<string, number> | null>(null);
  const [checking, setChecking] = useState<Set<string>>(() => new Set());
  /** Riders who book and don't come. */
  const [missing, setMissing] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const today = getPakistanDate();
    void supabase
      .from('student_strikes')
      .select('student_id, strike_date, points, status')
      .gte('strike_date', `${today.slice(0, 7)}-01`)
      .limit(5000)
      .then(({ data, error }) => {
        if (error) return;
        const rows = new Map<string, Strike[]>();
        for (const row of (data ?? []) as Strike[]) rows.set(row.student_id, [...(rows.get(row.student_id) ?? []), row]);
        setScores(new Map([...rows].map(([id, list]) => [id, monthScore(list, today)])));
      });
    void fetchMissedRiders(supabase).then(({ data }) => setMissing(new Set(data.map((item) => item.id))));
    if (canSeeMoney)
      void supabase
        .from('fee_receipts')
        .select('student_id')
        .eq('status', 'pending')
        .limit(1000)
        .then(({ data }) => setChecking(new Set((data ?? []).map((row) => row.student_id as string))));
  }, [canSeeMoney, supabase]);
  const departmentOf = useMemo(() => new Map(departureGroups.map((group) => [group.id, group.department])), [departureGroups]);

  const matchingStudents = students.filter((student) => {
    const query = studentSearch.trim().toLocaleLowerCase();
    const matchesSearch =
      !query ||
      [student.full_name, student.email, student.institution, student.routes?.name, student.cnic_last4, student.pickup_area]
        .some((value) => value?.toLocaleLowerCase().includes(query));
    const matchesRoute =
      studentRouteFilter === 'all' ||
      (studentRouteFilter === 'unassigned'
        ? !student.route_id
        : student.route_id === studentRouteFilter);
    const matchesFee =
      studentFeeFilter === 'all' || student.fee_status === studentFeeFilter;
    const group = departureGroups.find((item) => item.id === student.departure_group_id);
    const matchesUniversity = studentUniversityFilter === 'all' ||
      (studentUniversityFilter === 'unassigned' ? !student.institution : student.institution === studentUniversityFilter || group?.university === studentUniversityFilter);
    const matchesDepartment = studentDepartmentFilter === 'all' || group?.department === studentDepartmentFilter;
    const matchesPickup = studentPickupFilter === 'all' || student.pickup_area === studentPickupFilter;
    return matchesSearch && matchesRoute && matchesFee && matchesUniversity && matchesDepartment && matchesPickup;
  }).sort((a, b) => {
    const groupA = departureGroups.find((item) => item.id === a.departure_group_id);
    const groupB = departureGroups.find((item) => item.id === b.departure_group_id);
    const value = (student: Student, group: DepartureGroup | undefined) => ({
      name: riderName(student), university: student.institution ?? group?.university ?? '',
      department: group?.department ?? '', pickup: student.pickup_area ?? '', fee: student.fee_status ?? '', route: student.routes?.name ?? '',
    })[studentSort as 'name' | 'university' | 'department' | 'pickup' | 'fee' | 'route'];
    const compared = String(value(a, groupA)).localeCompare(String(value(b, groupB)), undefined, { numeric: true, sensitivity: 'base' });
    return studentSortDirection === 'asc' ? compared : -compared;
  });

  const departments = uniqueOptions(departureGroups.map((group) => group.department));
  const pickupAreas = uniqueOptions(students.map((student) => student.pickup_area));
  const studentsPerPage = 50;
  const pageCount = Math.max(1, Math.ceil(matchingStudents.length / studentsPerPage));

  const visibleStudents = matchingStudents.slice(
    studentPage * studentsPerPage,
    (studentPage + 1) * studentsPerPage,
  );

  const allVisibleSelected =
    visibleStudents.length > 0 &&
    visibleStudents.every((student) => selectedStudentIds.includes(student.id));

  const saveRider = async (student: Student, changes: Pick<Student, 'institution' | 'route_id' | 'gender'>) => {
    const { error } = await supabase.from('profiles').update(changes).eq('id', student.id);
    if (error) {
      // The form stays open with the changes.
      say('error', failText(`Couldn’t save ${riderName(student)}`, error.message));
      return false;
    }
    const routeName = routes.find((route) => route.id === changes.route_id)?.name;
    setStudents((prev) => prev.map((row) => (row.id === student.id ? { ...row, ...changes, routes: routeName ? { name: routeName } : undefined } : row)));
    say('ok', `${riderName(student)} saved.`);
    return true;
  };

  const handleMarkSelectedPaid = async () => {
    if (!selectedStudentIds.length) return;
    setBulkUpdatingFees(true);
    // One month each, and only for students who owe one.
    const owing = students.filter((student) => selectedStudentIds.includes(student.id) && feeState(student, getPakistanDate(), 0).owed > 0);
    const done: string[] = [];
    let problem = '';
    for (const student of owing) {
      const { error } = await supabase.rpc('record_fee_payment', { p_student: student.id });
      if (error) problem = error.message;
      else done.push(student.id);
    }
    if (problem) say('error', `Couldn’t update fees: ${problem}`);
    else say('ok', done.length ? `Recorded one month’s fee for ${done.length} student${done.length === 1 ? '' : 's'}.` : 'None of these students have a fee due.');
    if (done.length) {
      void logAdminActivity('Marked students as paid', { count: done.length, student_ids: done });
      await onFees(done);
    }
    if (!problem) {
      setSelectedStudentIds([]);
      setStudentPage(0);
    }
    setBulkUpdatingFees(false);
  };

  const select = 'min-h-10 min-w-0 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-[13px] text-white outline-none focus:border-yellow-400';
  const filter = (set: (value: string) => void) => (event: React.ChangeEvent<HTMLSelectElement>) => {
    set(event.target.value);
    setStudentPage(0);
    setSelectedStudentIds([]);
  };
  const unpaid = students.filter((student) => student.fee_status !== 'paid').length;
  const hiddenFilters = [studentDepartmentFilter, studentPickupFilter].filter((value) => value !== 'all').length;
  const togglePage = () => {
    const pageIds = visibleStudents.map((student) => student.id);
    setSelectedStudentIds((current) => (allVisibleSelected ? current.filter((id) => !pageIds.includes(id)) : [...new Set([...current, ...pageIds])]));
  };
  const toggleOne = (id: string, on: boolean) => setSelectedStudentIds((current) => (on ? [...current, id] : current.filter((item) => item !== id)));
  const feePill = (student: Student) =>
    student.fee_status === 'paid' ? <Pill tone="good">Paid</Pill> : checking.has(student.id) ? <Pill tone="warn">Checking</Pill> : <Pill tone="bad">Due</Pill>;
  const scoreCell = (student: Student) => {
    if (!scores) return <span className="text-zinc-500">…</span>;
    const score = scores.get(student.id) ?? FULL_SCORE;
    return score === FULL_SCORE ? <span className="ee-mono text-zinc-300">{score}</span> : <Pill tone={scoreTone(score)}>{score}</Pill>;
  };
  const first = matchingStudents.length ? studentPage * studentsPerPage + 1 : 0;
  const last = Math.min((studentPage + 1) * studentsPerPage, matchingStudents.length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="relative min-w-0 flex-1 basis-56 sm:max-w-xs">
          <span className="sr-only">Search students</span>
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={studentSearch}
            onChange={(event) => {
              setStudentSearch(event.target.value);
              setStudentPage(0);
              setSelectedStudentIds([]);
            }}
            placeholder="Search name, email, stop…"
            className={`${select} w-full !pl-9`}
          />
        </label>
        <select aria-label="Filter by campus" value={studentUniversityFilter} onChange={filter(setStudentUniversityFilter)} className={`${select} flex-1 basis-32 sm:max-w-48`}>
          <option value="all">Campus: All</option>
          <option value="unassigned">No campus set</option>
          {universities.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <select aria-label="Filter by route" value={studentRouteFilter} onChange={filter(setStudentRouteFilter)} className={`${select} flex-1 basis-32 sm:max-w-48`}>
          <option value="all">Route: All</option>
          <option value="unassigned">No route assigned</option>
          {routes.map((route) => (
            <option key={route.id} value={route.id}>
              {route.name}
            </option>
          ))}
        </select>
        {canSeeMoney && (
          <select aria-label="Filter by fee status" value={studentFeeFilter} onChange={filter(setStudentFeeFilter)} className={`${select} flex-1 basis-32 sm:max-w-44`}>
            <option value="all">Fee status: All</option>
            <option value="unpaid">Due ({unpaid})</option>
            <option value="paid">Paid ({students.length - unpaid})</option>
          </select>
        )}
        <button type="button" aria-expanded={moreFilters} onClick={() => setMoreFilters((value) => !value)} className="flex min-h-10 items-center gap-1.5 rounded-lg border border-zinc-700 px-3 text-[13px] font-medium text-zinc-300 hover:border-zinc-500 hover:text-white">
          <Icon name="filter" size={15} /> More{hiddenFilters ? ` (${hiddenFilters})` : ''}
        </button>
        {canSeeMoney && (
          <button
            type="button"
            disabled={!selectedStudentIds.length || bulkUpdatingFees}
            onClick={() => void handleMarkSelectedPaid()}
            className="ml-auto min-h-10 rounded-lg bg-yellow-400 px-4 text-[13px] font-semibold text-black transition disabled:cursor-not-allowed disabled:opacity-40"
          >
            {bulkUpdatingFees ? 'Updating…' : `Mark selected paid${selectedStudentIds.length ? ` (${selectedStudentIds.length})` : ''}`}
          </button>
        )}
      </div>
      {moreFilters && (
        <div className="ee-enter flex flex-wrap gap-2.5">
          <select aria-label="Filter by department" value={studentDepartmentFilter} onChange={filter(setStudentDepartmentFilter)} className={`${select} flex-1 basis-40 sm:max-w-56`}>
            <option value="all">Department: All</option>
            {departments.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <select aria-label="Filter by pickup area" value={studentPickupFilter} onChange={filter(setStudentPickupFilter)} className={`${select} flex-1 basis-40 sm:max-w-56`}>
            <option value="all">Pickup area: All</option>
            {pickupAreas.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <select aria-label="Sort students" value={studentSort} onChange={(event) => setStudentSort(event.target.value)} className={`${select} flex-1 basis-40 sm:max-w-56`}>
            <option value="name">Sort: Name</option>
            <option value="university">Sort: Campus</option>
            <option value="department">Sort: Department</option>
            <option value="pickup">Sort: Pickup area</option>
            <option value="fee">Sort: Fee status</option>
            <option value="route">Sort: Route</option>
          </select>
          <button type="button" onClick={() => setStudentSortDirection((direction) => (direction === 'asc' ? 'desc' : 'asc'))} className="min-h-10 rounded-lg border border-zinc-700 px-3 text-[13px] text-zinc-200 hover:border-zinc-500">
            {studentSortDirection === 'asc' ? 'A to Z ↑' : 'Z to A ↓'}
          </button>
        </div>
      )}

      <div className={`grid items-start gap-4 ${rider ? 'xl:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]' : ''}`}>
        <section aria-labelledby="riders-title" className={`${panel} overflow-hidden`}>
          <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3.5">
            <h2 id="riders-title" className="text-[15px] font-semibold text-white">
              Riders directory
            </h2>
            {canSeeMoney && (
              <label className="flex items-center gap-2 text-xs text-zinc-400 md:hidden">
                <input type="checkbox" checked={allVisibleSelected} onChange={togglePage} className="h-4 w-4 accent-yellow-400" /> Select page
              </label>
            )}
          </div>

          {/* Phones: one card a rider. */}
          <ul className="divide-y divide-zinc-800 md:hidden">
            {visibleStudents.map((student) => (
              <li key={student.id} className={`flex items-center gap-3 px-4 py-3 ${rider?.id === student.id ? 'bg-yellow-400/[0.08]' : ''}`}>
                {canSeeMoney && (
                  <input type="checkbox" aria-label={`Select ${riderName(student)}`} checked={selectedStudentIds.includes(student.id)} onChange={(event) => toggleOne(student.id, event.target.checked)} className="h-5 w-5 shrink-0 accent-yellow-400" />
                )}
                <button type="button" onClick={() => setOpenRider({ id: student.id, edit: false })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <RiderAvatar name={riderName(student)} photoPath={student.photo_path} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-white">{riderName(student)}</span>
                    {missing.has(student.id) && <span className="block text-xs font-medium text-amber-200">Books but doesn’t come</span>}
                    <span className="block truncate text-xs text-zinc-400">{[student.institution, vanOf.get(student.id) ?? student.routes?.name ?? 'No route'].filter(Boolean).join(' · ')}</span>
                    {(scores?.get(student.id) ?? FULL_SCORE) < WARN_BELOW && <span className="mt-1 block text-xs text-amber-200">Score {scores!.get(student.id)}</span>}
                  </span>
                </button>
                {canSeeMoney && feePill(student)}
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-zinc-950/60 text-xs text-zinc-400">
                <tr>
                  {canSeeMoney && (
                    <th className="w-12 py-2.5 pl-4">
                      <input type="checkbox" aria-label={`Select this page (${visibleStudents.length})`} checked={allVisibleSelected} onChange={togglePage} className="block h-4 w-4 accent-yellow-400" />
                    </th>
                  )}
                  <th className={`px-2 py-2.5 font-medium ${canSeeMoney ? '' : 'pl-4'}`}>Rider</th>
                  <th className="px-2 py-2.5 font-medium">Campus &amp; dept</th>
                  <th className="px-2 py-2.5 font-medium">Assigned route &amp; stop</th>
                  <th className={`px-2 py-2.5 font-medium ${canSeeMoney ? '' : 'pr-4'}`}>Score</th>
                  {canSeeMoney && <th className="px-2 py-2.5 pr-4 font-medium">Fee status</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {visibleStudents.map((student) => {
                  const on = rider?.id === student.id;
                  const van = vanOf.get(student.id);
                  return (
                    <tr key={student.id} onClick={() => setOpenRider({ id: student.id, edit: false })} className={`cursor-pointer transition ${on ? 'bg-yellow-400/[0.1] shadow-[inset_3px_0_0_#e8bb40,inset_0_1px_0_#e8bb40,inset_0_-1px_0_#e8bb40]' : 'hover:bg-white/[0.025]'}`}>
                      {canSeeMoney && (
                        <td className="py-3 pl-4" onClick={(event) => event.stopPropagation()}>
                          <input type="checkbox" aria-label={`Select ${riderName(student)}`} checked={selectedStudentIds.includes(student.id)} onChange={(event) => toggleOne(student.id, event.target.checked)} className="block h-4 w-4 accent-yellow-400" />
                        </td>
                      )}
                      <td className={`max-w-56 px-2 py-3 ${canSeeMoney ? '' : 'pl-4'}`}>
                        <span className="flex items-center gap-3">
                          <RiderAvatar name={riderName(student)} photoPath={student.photo_path} />
                          <span className="min-w-0">
                            <button type="button" aria-pressed={on} className="block max-w-full truncate text-left text-sm font-medium text-white">
                              {riderName(student)}
                            </button>
                            <span className="block truncate text-xs text-zinc-400">{student.cnic_last4 ? `No. ${student.cnic_last4}` : student.email}</span>
                            {missing.has(student.id) && <span className="block text-xs font-medium text-amber-200">Books but doesn’t come</span>}
                          </span>
                        </span>
                      </td>
                      <td className="max-w-44 px-2 py-3 text-zinc-300">
                        <span className="line-clamp-2">{[student.institution ?? 'Campus not set', departmentOf.get(student.departure_group_id ?? '')].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td className="max-w-52 px-2 py-3 text-zinc-300">
                        {van || student.route_id ? (
                          <span className="line-clamp-2">
                            {van && <span className="ee-mono font-medium text-white">{van}</span>}
                            {van && ' · '}
                            {student.pickup_area ?? student.routes?.name ?? 'Stop not set'}
                          </span>
                        ) : (
                          <span className="text-amber-200">No route</span>
                        )}
                      </td>
                      <td className={`whitespace-nowrap px-2 py-3 ${canSeeMoney ? '' : 'pr-4'}`}>{scoreCell(student)}</td>
                      {canSeeMoney && <td className="px-2 py-3 pr-4">{feePill(student)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {matchingStudents.length === 0 && <p className="px-4 py-10 text-center text-sm text-zinc-400">No students match these search and filter settings.</p>}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 px-4 py-3">
            <p className="text-xs text-zinc-400">
              Showing {first}–{last} of {matchingStudents.length} riders · Page {studentPage + 1} of {pageCount}
            </p>
            {pageCount > 1 && (
              <div className="flex gap-2">
                <button type="button" disabled={studentPage === 0} onClick={() => { setStudentPage((page) => page - 1); setSelectedStudentIds([]); }} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">Previous</button>
                <button type="button" disabled={studentPage + 1 >= pageCount} onClick={() => { setStudentPage((page) => page + 1); setSelectedStudentIds([]); }} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">Next</button>
              </div>
            )}
          </div>
        </section>

        {rider && (
          <div className="min-w-0 xl:self-stretch">
            <RiderCard key={rider.id} supabase={supabase} rider={rider} department={departmentOf.get(rider.departure_group_id ?? '') ?? null} canSeeMoney={canSeeMoney}
          canSeeCnic={canSeeCnic} canEdit={canEdit} routes={routes} startEditing={canEdit && (openRider?.edit ?? false)} onClose={closeRider} onSave={(changes) => saveRider(rider, changes)} />
            {rider.payment_proof_url && canSeeMoney && (
              <details className={`${panel} mt-4 hidden p-4 xl:block`}>
                <summary className="cursor-pointer text-xs font-medium text-yellow-300">Payment proof from sign-up</summary>
                <div className="mt-3">
                  <ProofViewer value={rider.payment_proof_url} label={`${riderName(rider)} payment proof`} />
                </div>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
