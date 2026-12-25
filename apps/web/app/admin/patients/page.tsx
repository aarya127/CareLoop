'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import {
  Search,
  Filter,
  Download,
  Upload,
  Plus,
  Phone,
  MessageSquare,
  Calendar,
  User,
  AlertCircle,
  Pill,
  DollarSign,
  ChevronDown,
  X,
} from 'lucide-react';
import { AppointmentFormModal } from '@/components/appointments/appointment-form-modal';
import { NewPatientSignUps } from '@/components/patients/new-patient-sign-ups';
import { api } from '@/lib/api';
import { formatApptDate, formatSlotTime, type AppointmentRecord } from '@/lib/api/appointments';
import { formatBirthDate, type PatientListItem } from '@/lib/api/patients';
import { useAuth } from '@/lib/auth/auth-context';
import { MANAGEMENT_ROLES } from '@/lib/auth/types';
import { ApiError } from '@/lib/http/api-error';
import { apiFetch } from '@/lib/http/api-fetch';
import { toE164 } from '@/lib/utils/phone';

const PAGE_SIZE = 50;

type SortField = 'name' | 'age' | 'nextAppointment' | 'lastVisit';
type SortDirection = 'asc' | 'desc';

interface FilterState {
  hasAllergies: boolean;
  requiresPreMed: boolean;
  hasBalance: boolean;
  doctors: string[];
}

interface AdminPatientCard extends PatientListItem {
  email: string;
  age: number;
  primary_doctor_name: string;
  next_appointment_date?: string | null;
  last_visit_date?: string | null;
  has_allergies?: boolean;
  requires_pre_medication?: boolean;
  has_outstanding_balance?: number | null;
}

export default function AdminPatientsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [bookingFor, setBookingFor] = useState<PatientListItem | null>(null);
  const [bookings, setBookings] = useState(0);
  const [lastBooked, setLastBooked] = useState<AppointmentRecord | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(0);
  const [totalPatients, setTotalPatients] = useState(0);
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [allPatients, setAllPatients] = useState<AdminPatientCard[]>([]);
  const [isPatientsLoading, setIsPatientsLoading] = useState(true);
  const [patientsError, setPatientsError] = useState('');
  const [filters, setFilters] = useState<FilterState>({
    hasAllergies: false,
    requiresPreMed: false,
    hasBalance: false,
    doctors: [],
  });
  const [showFilters, setShowFilters] = useState(false);
  const [showAddPatientModal, setShowAddPatientModal] = useState(false);
  const [isCreatingPatient, setIsCreatingPatient] = useState(false);
  const [createPatientError, setCreatePatientError] = useState('');
  const [newPatientForm, setNewPatientForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    dateOfBirth: '',
    patientType: 'existing',
  });

  // Search, sort and paging happen in the database, so they cover every patient.
  const latestRequest = useRef(0);
  const loadPatients = React.useCallback(async () => {
    const request = ++latestRequest.current;
    setIsPatientsLoading(true);
    setPatientsError('');
    try {
      const query = new URLSearchParams({
        search: searchTerm.trim(),
        sort: sortField,
        direction: sortDirection,
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      const result = await apiFetch<{ rows: AdminPatientCard[]; total: number }>(
        `/patients?${query}`,
      );
      if (request !== latestRequest.current) return; // a newer search has replaced this one
      setAllPatients(result.rows);
      setTotalPatients(result.total);
    } catch {
      if (request !== latestRequest.current) return;
      setPatientsError('Unable to load patients from database.');
      setAllPatients([]);
      setTotalPatients(0);
    }
    setIsPatientsLoading(false);
  }, [searchTerm, sortField, sortDirection, page]);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput);
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    void loadPatients();
  }, [loadPatients]);

  // Get unique doctors for filter
  const uniqueDoctors = Array.from(new Set(allPatients.map((p) => p.primary_doctor_name)));

  const visiblePatients = useMemo(
    () =>
      allPatients.filter((patient) => {
        if (filters.hasAllergies && !patient.has_allergies) return false;
        if (filters.requiresPreMed && !patient.requires_pre_medication) return false;
        if (filters.hasBalance && !patient.has_outstanding_balance) return false;
        return (
          filters.doctors.length === 0 || filters.doctors.includes(patient.primary_doctor_name)
        );
      }),
    [allPatients, filters],
  );

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const toggleDoctorFilter = (doctor: string) => {
    setFilters((prev) => ({
      ...prev,
      doctors: prev.doctors.includes(doctor)
        ? prev.doctors.filter((d) => d !== doctor)
        : [...prev.doctors, doctor],
    }));
  };

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return 'N/A';
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const hasActiveFilters =
    filters.hasAllergies ||
    filters.requiresPreMed ||
    filters.hasBalance ||
    filters.doctors.length > 0;

  const openPatientRecord = (patientId: string) => {
    router.push(`/admin/patient-record?id=${patientId}`);
  };

  const closeAddPatientModal = () => {
    if (isCreatingPatient) return;
    setShowAddPatientModal(false);
    setCreatePatientError('');
  };

  const createPatient = async () => {
    setCreatePatientError('');

    if (!newPatientForm.firstName.trim() || !newPatientForm.lastName.trim()) {
      setCreatePatientError('First name and last name are required.');
      return;
    }

    const phone = newPatientForm.phone.trim() ? toE164(newPatientForm.phone) : null;
    if (newPatientForm.phone.trim() && !phone) {
      setCreatePatientError('Enter the phone number with its area code, such as 416 555 0123.');
      return;
    }

    setIsCreatingPatient(true);
    try {
      await api.post('/patients', {
        firstName: newPatientForm.firstName.trim(),
        lastName: newPatientForm.lastName.trim(),
        phone,
        dateOfBirth: newPatientForm.dateOfBirth || null,
        patientType: newPatientForm.patientType,
      });

      setShowAddPatientModal(false);
      setNewPatientForm({
        firstName: '',
        lastName: '',
        phone: '',
        dateOfBirth: '',
        patientType: 'existing',
      });
      await loadPatients();
    } catch (err) {
      setCreatePatientError(
        err instanceof ApiError ? err.message : 'Unable to create patient. Please try again.',
      );
    } finally {
      setIsCreatingPatient(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Patient List</h1>
          <p className="text-gray-600 mt-2">
            {isPatientsLoading
              ? 'Loading patients from database...'
              : totalPatients === 0
                ? 'No patients to show'
                : `Showing ${page * PAGE_SIZE + 1}–${page * PAGE_SIZE + allPatients.length} of ${totalPatients} patients`}
          </p>
          {patientsError && <p className="text-red-600 text-sm mt-2">{patientsError}</p>}
        </div>
        <div className="flex items-center space-x-3">
          {user && MANAGEMENT_ROLES.includes(user.role) && (
            <Link
              href="/admin/patients/import"
              className="flex items-center space-x-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Import</span>
            </Link>
          )}
          <button className="flex items-center space-x-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
            <Download className="w-4 h-4" />
            <span>Export</span>
          </button>
          <button
            onClick={() => setShowAddPatientModal(true)}
            className="flex items-center space-x-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Patient</span>
          </button>
        </div>
      </div>

      {lastBooked && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <p>
            Booked: {lastBooked.title}, {formatApptDate(lastBooked.start)} at{' '}
            {formatSlotTime(lastBooked.start)}.
          </p>
          <Link
            href={`/admin/calendar?date=${format(new Date(lastBooked.start), 'yyyy-MM-dd')}`}
            className="shrink-0 font-medium text-emerald-800 hover:underline"
          >
            See it on the calendar
          </Link>
        </div>
      )}

      <NewPatientSignUps refreshKey={bookings} onBook={setBookingFor} />

      {/* Search and Filters */}
      <div className="bg-white rounded-lg border border-gray-200 p-4">
        <div className="flex items-center space-x-4">
          {/* Search Bar */}
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name or phone..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
          </div>

          {/* Filter Toggle */}
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center space-x-2 px-4 py-2 border rounded-lg transition-colors ${
              showFilters || hasActiveFilters
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                : 'border-gray-300 hover:bg-gray-50'
            }`}
          >
            <Filter className="w-4 h-4" />
            <span>Filters</span>
            {hasActiveFilters && (
              <span className="ml-1 px-2 py-0.5 bg-indigo-600 text-white text-xs rounded-full">
                {Object.values(filters).flat().filter(Boolean).length}
              </span>
            )}
          </button>
        </div>
        {/* Sort */}
        <select
          value={`${sortField}-${sortDirection}`}
          onChange={(e) => {
            const [field, direction] = e.target.value.split('-') as [SortField, SortDirection];
            setSortField(field);
            setSortDirection(direction);
            setPage(0);
          }}
          className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="name-asc">Name (A-Z)</option>
          <option value="name-desc">Name (Z-A)</option>
          <option value="age-asc">Age (Low-High)</option>
          <option value="age-desc">Age (High-Low)</option>
          <option value="nextAppointment-asc">Next Appointment (Soon)</option>
          <option value="nextAppointment-desc">Next Appointment (Later)</option>
          <option value="lastVisit-asc">Last Visit (Oldest)</option>
          <option value="lastVisit-desc">Last Visit (Recent)</option>
        </select>
      </div>

      {/* Patient Table */}
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Patient
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Contact
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Primary Doctor
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Flags
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Next Appointment
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Last Visit
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {visiblePatients.map((patient) => (
                <tr
                  key={patient.id}
                  className="hover:bg-gray-50 transition-colors cursor-pointer"
                  onClick={() => openPatientRecord(patient.id)}
                >
                  {/* Patient Info */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-medium">
                        {patient.first_name.charAt(0)}
                        {patient.last_name.charAt(0)}
                      </div>
                      <div className="ml-4">
                        <div className="text-sm font-medium text-gray-900">
                          {patient.first_name} {patient.last_name}
                        </div>
                        <div className="text-sm text-gray-500">
                          {patient.age} years • DOB: {formatBirthDate(patient.date_of_birth)}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Contact */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900">{patient.phone}</div>
                    <div className="text-sm text-gray-500">{patient.email}</div>
                  </td>

                  {/* Primary Doctor */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900">{patient.primary_doctor_name}</div>
                  </td>

                  {/* Flags */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center space-x-2">
                      {patient.has_allergies && (
                        <div className="p-1.5 bg-yellow-100 rounded-lg" title="Has Allergies">
                          <AlertCircle className="w-4 h-4 text-yellow-600" />
                        </div>
                      )}
                      {patient.requires_pre_medication && (
                        <div
                          className="p-1.5 bg-purple-100 rounded-lg"
                          title="Requires Pre-Medication"
                        >
                          <Pill className="w-4 h-4 text-purple-600" />
                        </div>
                      )}
                      {Boolean(patient.has_outstanding_balance) && (
                        <div className="p-1.5 bg-red-100 rounded-lg" title="Outstanding Balance">
                          <DollarSign className="w-4 h-4 text-red-600" />
                        </div>
                      )}
                      {!patient.has_allergies &&
                        !patient.requires_pre_medication &&
                        !patient.has_outstanding_balance && (
                          <span className="text-sm text-gray-400">None</span>
                        )}
                    </div>
                  </td>

                  {/* Next Appointment */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900">
                      {formatDate(patient.next_appointment_date)}
                    </div>
                  </td>

                  {/* Last Visit */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900">
                      {formatDate(patient.last_visit_date)}
                    </div>
                  </td>

                  {/* Actions */}
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="flex items-center justify-end space-x-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openPatientRecord(patient.id);
                        }}
                        className="p-2 text-gray-600 hover:bg-indigo-50 hover:text-indigo-600 rounded-lg transition-colors"
                        title="View Full Dental Record"
                      >
                        <User className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setBookingFor(patient);
                        }}
                        className="p-2 text-gray-600 hover:bg-green-50 hover:text-green-600 rounded-lg transition-colors"
                        title="Book Appointment"
                      >
                        <Calendar className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => e.stopPropagation()}
                        className="p-2 text-gray-600 hover:bg-blue-50 hover:text-blue-600 rounded-lg transition-colors"
                        title="Call Patient"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => e.stopPropagation()}
                        className="p-2 text-gray-600 hover:bg-purple-50 hover:text-purple-600 rounded-lg transition-colors"
                        title="Send Message"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {!isPatientsLoading && !patientsError && visiblePatients.length === 0 && (
          <div className="text-center py-12">
            <User className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <p className="text-gray-600 font-medium">No patients found</p>
            <p className="text-gray-500 text-sm mt-1">Try adjusting your search or filters</p>
          </div>
        )}
      </div>

      {totalPatients > PAGE_SIZE && (
        <div className="flex items-center justify-end gap-3 text-sm text-gray-600">
          <button
            onClick={() => setPage((p) => p - 1)}
            disabled={page === 0 || isPatientsLoading}
            className="rounded-lg border border-gray-300 px-4 py-2 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Previous
          </button>
          <span>
            Page {page + 1} of {Math.ceil(totalPatients / PAGE_SIZE)}
          </span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={(page + 1) * PAGE_SIZE >= totalPatients || isPatientsLoading}
            className="rounded-lg border border-gray-300 px-4 py-2 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Next
          </button>
        </div>
      )}

      <AppointmentFormModal
        isOpen={Boolean(bookingFor)}
        onClose={() => setBookingFor(null)}
        practiceId={user?.practiceId ?? ''}
        userId={user?.id ?? ''}
        defaultPatient={bookingFor ?? undefined}
        onSaved={(appt) => {
          setLastBooked(appt);
          setBookings((n) => n + 1);
          void loadPatients();
        }}
      />

      {showAddPatientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <h2 className="text-xl font-semibold text-gray-900">Add Patient</h2>
              <button
                onClick={closeAddPatientModal}
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 px-6 py-5 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">First Name</label>
                <input
                  value={newPatientForm.firstName}
                  onChange={(e) =>
                    setNewPatientForm((prev) => ({ ...prev, firstName: e.target.value }))
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="John"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Last Name</label>
                <input
                  value={newPatientForm.lastName}
                  onChange={(e) =>
                    setNewPatientForm((prev) => ({ ...prev, lastName: e.target.value }))
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Doe"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Phone</label>
                <input
                  value={newPatientForm.phone}
                  onChange={(e) =>
                    setNewPatientForm((prev) => ({ ...prev, phone: e.target.value }))
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="416 555 0123"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={newPatientForm.dateOfBirth}
                  onChange={(e) =>
                    setNewPatientForm((prev) => ({ ...prev, dateOfBirth: e.target.value }))
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-sm font-medium text-gray-700">Patient Type</label>
                <select
                  value={newPatientForm.patientType}
                  onChange={(e) =>
                    setNewPatientForm((prev) => ({ ...prev, patientType: e.target.value }))
                  }
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="existing">Existing</option>
                  <option value="new">New</option>
                </select>
              </div>

              {createPatientError && (
                <p className="md:col-span-2 text-sm text-red-600">{createPatientError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-gray-200 px-6 py-4">
              <button
                onClick={closeAddPatientModal}
                disabled={isCreatingPatient}
                className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={createPatient}
                disabled={isCreatingPatient}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isCreatingPatient ? 'Saving...' : 'Save Patient'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
