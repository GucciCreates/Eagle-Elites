'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import dynamic from 'next/dynamic';
import SectionLoading from '@/components/section-loading';
import { useToaster } from '@/components/ui/toast';
import { failText } from '@/lib/offline';
import { normalizePkPhone } from '@/lib/phone';
import { uniqueOptions } from '@/lib/admin/unique-options';
import { fetchFeePayments } from '@/lib/admin/queries';
import type { Student, Route, DepartureGroup, FeePayment } from '@/components/admin/dashboard-types';
const ProofViewer = dynamic(() => import('@/components/admin/proof-viewer'), { loading: () => <SectionLoading /> });

/** Admin › People › Students: search, filter, edit riders and mark fees paid in bulk. */
export default function StudentsTab({ students, routes, departureGroups, universities, studentRouteFilter, setStudentRouteFilter, studentPage, setStudentPage, setStudents, setFeePayments, feeReportMonth, logAdminActivity }: { students: Student[]; routes: Route[]; departureGroups: DepartureGroup[]; universities: string[]; studentRouteFilter: string; setStudentRouteFilter: (route: string) => void; studentPage: number; setStudentPage: React.Dispatch<React.SetStateAction<number>>; setStudents: React.Dispatch<React.SetStateAction<Student[]>>; setFeePayments: React.Dispatch<React.SetStateAction<FeePayment[]>>; feeReportMonth: string; logAdminActivity: (action: string, details: Record<string, unknown>) => Promise<void> }) {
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
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);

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
      name: student.full_name, enrollment: student.cnic_last4 ?? '', university: student.institution ?? group?.university ?? '',
      department: group?.department ?? '', pickup: student.pickup_area ?? '', fee: student.fee_status ?? '', route: student.routes?.name ?? '',
    })[studentSort as 'name' | 'enrollment' | 'university' | 'department' | 'pickup' | 'fee' | 'route'];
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

  const handleSaveStudent = async () => {
    if (!editingStudent) return;
    setSavingStudent(true);

    const { error } = await supabase
      .from('profiles')
      .update({
        institution: editingStudent.institution,
        route_id: editingStudent.route_id,
        fee_status: editingStudent.fee_status,
      })
      .eq('id', editingStudent.id);
    if (error) {
      // Keep the editor open with the changes.
      say('error', failText(`Couldn’t save ${editingStudent.full_name}`, error.message));
      setSavingStudent(false);
      return;
    }

    setStudents((prev) =>
      prev.map((student) =>
        student.id === editingStudent.id
          ? { ...student, ...editingStudent }
          : student,
      ),
    );
    setEditingStudent(null);
    setSavingStudent(false);
  };

  const handleMarkSelectedPaid = async () => {
    if (!selectedStudentIds.length) return;
    setBulkUpdatingFees(true);
    const { error } = await supabase
      .from('profiles')
      .update({ fee_status: 'paid' })
      .in('id', selectedStudentIds);
    if (error) {
      say('error', `Couldn’t update fees: ${error.message}`);
    } else {
      const selected = new Set(selectedStudentIds);
      setStudents((prev) =>
        prev.map((student) =>
          selected.has(student.id) ? { ...student, fee_status: 'paid' } : student,
        ),
      );
      say('ok', `Marked ${selectedStudentIds.length} student${selectedStudentIds.length === 1 ? '' : 's'} as paid.`);
      void logAdminActivity('Marked students as paid', { count: selectedStudentIds.length, student_ids: selectedStudentIds });
      const { data: paymentRows } = await fetchFeePayments(supabase, feeReportMonth);
      if (paymentRows) setFeePayments(paymentRows as FeePayment[]);
      setSelectedStudentIds([]);
      setStudentPage(0);
    }
    setBulkUpdatingFees(false);
  };

  // The edit panel shares the row on wide screens, so the table keeps its columns only where they fit.
  const columns = editingStudent
    ? 'sm:flex'
    : 'lg:grid lg:grid-cols-[1.25rem_minmax(0,1.4fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_4rem_9rem]';

  return (
    <div className={`grid grid-cols-1 gap-6 ${editingStudent ? 'xl:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)]' : ''}`}>
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
        <h2 className="mb-5 text-xl font-semibold text-white">
          All Students ({students.length})
        </h2>

        <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
          <label className="sr-only" htmlFor="student-search">Search students</label>
          <input
            id="student-search"
            type="search"
            value={studentSearch}
            onChange={(event) => {
              setStudentSearch(event.target.value);
              setStudentPage(0);
              setSelectedStudentIds([]);
            }}
            placeholder="Search name, enrolment no., email…"
            className="col-span-2 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-yellow-400"
          />
          <label className="sr-only" htmlFor="student-route-filter">Filter by route</label>
          <select
            id="student-route-filter"
            value={studentRouteFilter}
            onChange={(event) => {
              setStudentRouteFilter(event.target.value);
              setStudentPage(0);
              setSelectedStudentIds([]);
            }}
            className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
          >
            <option value="all">All routes</option>
            <option value="unassigned">No route assigned</option>
            {routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}
          </select>
          <label className="sr-only" htmlFor="student-fee-filter">Filter by fee status</label>
          <select
            id="student-fee-filter"
            value={studentFeeFilter}
            onChange={(event) => {
              setStudentFeeFilter(event.target.value);
              setStudentPage(0);
              setSelectedStudentIds([]);
            }}
            className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
          >
            <option value="all">All fee statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="paid">Paid</option>
          </select>
          <label className="sr-only" htmlFor="student-university-filter">Filter by university</label>
          <select id="student-university-filter" value={studentUniversityFilter} onChange={(event) => { setStudentUniversityFilter(event.target.value); setStudentPage(0); setSelectedStudentIds([]); }} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400">
            <option value="all">All universities</option><option value="unassigned">No university</option>
            {universities.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <label className="sr-only" htmlFor="student-department-filter">Filter by department</label>
          <select id="student-department-filter" value={studentDepartmentFilter} onChange={(event) => { setStudentDepartmentFilter(event.target.value); setStudentPage(0); setSelectedStudentIds([]); }} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400">
            <option value="all">All departments</option>{departments.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <label className="sr-only" htmlFor="student-pickup-filter">Filter by pickup area</label>
          <select id="student-pickup-filter" value={studentPickupFilter} onChange={(event) => { setStudentPickupFilter(event.target.value); setStudentPage(0); setSelectedStudentIds([]); }} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400">
            <option value="all">All pickup areas</option>{pickupAreas.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <label className="sr-only" htmlFor="student-sort">Sort students</label>
          <select id="student-sort" value={studentSort} onChange={(event) => setStudentSort(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400">
            <option value="name">Sort: Name</option><option value="enrollment">Sort: Enrolment no.</option><option value="university">Sort: University</option><option value="department">Sort: Department</option><option value="pickup">Sort: Pickup area</option><option value="fee">Sort: Fee status</option><option value="route">Sort: Route</option>
          </select>
          <button type="button" onClick={() => setStudentSortDirection((direction) => direction === 'asc' ? 'desc' : 'asc')} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-200 hover:border-yellow-400">{studentSortDirection === 'asc' ? 'Ascending ↑' : 'Descending ↓'}</button>
        </div>

        <div className="mb-3 flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={() => {
                const pageIds = visibleStudents.map((student) => student.id);
                setSelectedStudentIds((current) =>
                  allVisibleSelected
                    ? current.filter((id) => !pageIds.includes(id))
                    : [...new Set([...current, ...pageIds])],
                );
              }}
              className="h-4 w-4 accent-yellow-400"
            />
            Select this page ({visibleStudents.length})
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-zinc-500">{selectedStudentIds.length} selected</span>
            <button
              type="button"
              disabled={!selectedStudentIds.length || bulkUpdatingFees}
              onClick={() => void handleMarkSelectedPaid()}
              className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {bulkUpdatingFees ? 'Updating…' : 'Mark selected paid'}
            </button>
          </div>
        </div>

        <div className={`mb-2 hidden gap-3 px-3 text-[10px] uppercase tracking-wide text-zinc-500 ${editingStudent ? '' : columns}`}>
          <span></span><span>Name / enrolment</span><span>University / department</span><span>Pickup / route</span><span>Fee</span><span></span>
        </div>
        <div className="space-y-2">
          {visibleStudents.map((student) => (
            <div key={student.id} className={`flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-3 ${columns}`}>
              <input
                type="checkbox"
                aria-label={`Select ${student.full_name}`}
                checked={selectedStudentIds.includes(student.id)}
                onChange={(event) => setSelectedStudentIds((current) => event.target.checked ? [...current, student.id] : current.filter((id) => id !== student.id))}
                className="h-4 w-4 shrink-0 accent-yellow-400"
              />
              <div className="min-w-0 flex-1 basis-[55%] sm:basis-0">
                <p className="truncate font-medium text-white">{student.full_name}</p>
                <p className="truncate text-xs text-zinc-400">{student.email}</p>
                <p className="truncate text-xs text-zinc-500">Enrolment: {student.cnic_last4 || '—'}</p>
              </div>
              <div className="hidden min-w-0 text-xs text-zinc-300 sm:block"><p className="truncate">{student.institution || '—'}</p><p className="truncate text-zinc-500">{departureGroups.find((group) => group.id === student.departure_group_id)?.department || '—'}</p></div>
              <div className="hidden min-w-0 text-xs text-zinc-300 sm:block"><p className="truncate">{student.pickup_area || 'Pickup not set'}</p><p className="truncate text-zinc-500">{student.routes?.name || 'No route'}</p></div>
              <span className={`shrink-0 justify-self-start rounded-full px-2 py-1 text-[10px] font-medium ${student.fee_status === 'paid' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
                {student.fee_status === 'paid' ? 'Paid' : 'Unpaid'}
              </span>
              <div className="flex w-full shrink-0 gap-2 pl-7 sm:w-auto sm:pl-0 lg:justify-self-end">
                {normalizePkPhone(student.phone) && <a href={`https://wa.me/${normalizePkPhone(student.phone)}?text=${encodeURIComponent(`Hello ${student.full_name}, this is Eagle Elites transport.`)}`} target="_blank" rel="noreferrer" aria-label={`Message ${student.full_name} on WhatsApp`} className="rounded-lg border border-emerald-700/60 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20">WhatsApp</a>}
                <button type="button" onClick={() => setEditingStudent(student)} className="rounded-lg bg-zinc-700 px-3 py-1.5 text-xs text-zinc-200 transition hover:bg-zinc-600">Edit</button>
              </div>
              {student.payment_proof_url && <details className="basis-full lg:col-span-full"><summary className="cursor-pointer text-xs font-medium text-yellow-300">View payment proof</summary><div className="mt-3 max-w-xl"><ProofViewer value={student.payment_proof_url} label={`${student.full_name} payment proof`} /></div></details>}
            </div>
          ))}
          {matchingStudents.length === 0 && (
            <div className="rounded-xl border border-dashed border-zinc-700 px-4 py-10 text-center text-sm text-zinc-400">No students match these search and filter settings.</div>
          )}
        </div>

        {matchingStudents.length > studentsPerPage && (
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-zinc-800 pt-4">
            <p className="text-xs text-zinc-500">Showing {studentPage * studentsPerPage + 1}–{Math.min((studentPage + 1) * studentsPerPage, matchingStudents.length)} of {matchingStudents.length}</p>
            <div className="flex gap-2">
              <button type="button" disabled={studentPage === 0} onClick={() => { setStudentPage((page) => page - 1); setSelectedStudentIds([]); }} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">Previous</button>
              <button type="button" disabled={studentPage + 1 >= pageCount} onClick={() => { setStudentPage((page) => page + 1); setSelectedStudentIds([]); }} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </div>

      {editingStudent && (
        <div className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-white">
              Edit Student
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setEditingStudent(null)}
              className="text-xl text-zinc-500 transition hover:text-white"
            >
              ×
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <p className="text-sm text-zinc-400">Name</p>
              <p className="text-lg font-medium text-white">
                {editingStudent.full_name}
              </p>
              <p className="text-xs text-zinc-500">
                {editingStudent.email}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-sm text-zinc-300">
                Destination
              </label>
              <input aria-label="Destination"
                value={editingStudent.institution ?? ''}
                onChange={(event) =>
                  setEditingStudent({
                    ...editingStudent,
                    institution: event.target.value,
                  })
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
                placeholder="e.g. Bahria University, PIMS Hospital"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm text-zinc-300">
                Route
              </label>
              <select aria-label="Route"
                value={editingStudent.route_id ?? ''}
                onChange={(event) =>
                  setEditingStudent({
                    ...editingStudent,
                    route_id: event.target.value,
                  })
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
              >
                <option value="">No route assigned</option>
                {routes.map((route) => (
                  <option key={route.id} value={route.id}>
                    {route.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm text-zinc-300">
                Fee Status
              </label>
              <select aria-label="Fee Status"
                value={editingStudent.fee_status}
                onChange={(event) =>
                  setEditingStudent({
                    ...editingStudent,
                    fee_status: event.target.value,
                  })
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
              >
                <option value="unpaid">Unpaid</option>
                <option value="paid">Paid</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleSaveStudent}
              className="w-full rounded-xl bg-gradient-to-r from-[#e8bb40] via-[#f1cf6c] to-[#d39f25] px-4 py-3 text-sm font-semibold text-slate-950 shadow-[0_15px_30px_rgba(232,187,64,0.3)]"
            >
              {savingStudent ? 'Saving...' : 'Save Changes →'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
