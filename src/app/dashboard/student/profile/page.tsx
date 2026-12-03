'use client';

import { useEffect, useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '@/src/lib/firebase';
import DashboardLayout from '@/src/components/dashboard/DashboardLayout';
import StudentSidebar from '@/src/components/dashboard/StudentSidebar';
import {
  UserRound,
  Mail,
  Phone,
  School,
  BookOpen,
  Hash,
  Save,
} from 'lucide-react';

type ProfileData = {
  fullName?: string;
  email?: string;
  matricNo?: string;
  matricNumber?: string;
  department?: string;
  level?: string;
  semester?: string;
  session?: string;
  phone?: string;
  phoneNumber?: string;
  role?: string;
};

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [departments, setDepartments] = useState<string[]>([]);

  const [profile, setProfile] = useState({
    fullName: '',
    email: '',
    matricNumber: '',
    department: '',
    level: '',
    semester: '',
    session: '',
    phoneNumber: '',
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setLoading(false);
        router.replace('/signin');
        return;
      }

      setUserId(user.uid);

      const snap = await getDoc(doc(db, 'users', user.uid));
      if (!snap.exists()) {
        setLoading(false);
        router.replace('/signin');
        return;
      }

      const data = snap.data() as ProfileData;

      if (data.role === 'staff') {
        setLoading(false);
        router.replace('/dashboard/staff');
        return;
      }

      if (data.role === 'admin') {
        setLoading(false);
        router.replace('/dashboard/staff');
        return;
      }

      const profileDepartment = data.department || '';
      setProfile({
        fullName: data.fullName || user.displayName || '',
        email: data.email || user.email || '',
        matricNumber: data.matricNumber || data.matricNo || '',
        department: profileDepartment,
        level: data.level || '',
        semester: data.semester || '',
        session: data.session || '',
        phoneNumber: data.phoneNumber || data.phone || '',
      });

      try {
        const getDepartments = httpsCallable<void, { departments: string[] }>(
          functions,
          'getAvailableDepartments'
        );
        const result = await getDepartments();
        const available = result.data.departments;
        setDepartments(
          profileDepartment && !available.includes(profileDepartment)
            ? [...available, profileDepartment].sort((a, b) => a.localeCompare(b))
            : available
        );
      } catch (error) {
        console.error('Could not load available departments:', error);
        setMessage('Could not load department choices. You can enter your department manually.');
      }

      setLoading(false);
    });

    return unsubscribe;
  }, [router]);

  function handleChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const { name, value } = e.target;
    setProfile((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      if (!profile.department.trim()) {
        setMessage('Select or enter your department before saving.');
        return;
      }
      if (!profile.level.trim()) {
        setMessage('Enter your current level before saving.');
        return;
      }
      await updateDoc(doc(db, 'users', userId), profile);
      setMessage('Profile updated successfully.');
    } catch (error: any) {
      setMessage(error?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <DashboardLayout title="My Profile" sidebar={<StudentSidebar />}>
        <p className="text-lg font-medium text-slate-600">Loading profile...</p>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="My Profile" sidebar={<StudentSidebar />}>
      <div className="mx-auto max-w-4xl rounded-3xl bg-white p-6 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
          <p className="mt-1 text-slate-600">
            Update your personal and academic details.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
          <InputField icon={UserRound} label="Full Name" name="fullName" value={profile.fullName} onChange={handleChange} />
          <InputField icon={Mail} label="Email" name="email" value={profile.email} onChange={handleChange} />
          <InputField icon={Hash} label="Matric No." name="matricNumber" value={profile.matricNumber} onChange={handleChange} />
          <label className="grid gap-2">
            <span className="text-sm font-medium text-slate-700">Department</span>
            {departments.length ? (
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                <School size={18} className="shrink-0 text-slate-400" />
                <select
                  name="department"
                  value={profile.department}
                  onChange={(event) =>
                    setProfile((previous) => ({
                      ...previous,
                      department: event.target.value,
                    }))
                  }
                  required
                  className="w-full min-w-0 bg-transparent outline-none"
                >
                  <option value="" disabled>Select your department</option>
                  {departments.map((department) => (
                    <option key={department} value={department}>{department}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                <School size={18} className="shrink-0 text-slate-400" />
                <input
                  name="department"
                  value={profile.department}
                  onChange={handleChange}
                  required
                  className="w-full bg-transparent outline-none"
                  placeholder="Enter your department"
                />
              </div>
            )}
          </label>
          <InputField icon={BookOpen} label="Level" name="level" value={profile.level} onChange={handleChange} required />
          <InputField icon={BookOpen} label="Semester" name="semester" value={profile.semester} onChange={handleChange} />
          <InputField icon={BookOpen} label="Session" name="session" value={profile.session} onChange={handleChange} />
          <InputField icon={Phone} label="Phone" name="phoneNumber" value={profile.phoneNumber} onChange={handleChange} />

          <div className="md:col-span-2 flex items-center justify-between">
            <p className="text-sm text-slate-500">
              These details are used for your complaint records.
            </p>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-full bg-brand-700 px-6 py-3 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
            >
              <Save size={16} />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>

          {message ? (
            <p className="md:col-span-2 text-sm text-slate-600">{message}</p>
          ) : null}
        </form>
      </div>
    </DashboardLayout>
  );
}

function InputField({
  icon: Icon,
  label,
  name,
  value,
  onChange,
  required = false,
}: {
  icon: React.ElementType;
  label: string;
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  required?: boolean;
}) {
  return (
    <label className="grid gap-2">
      {label ? <span className="text-sm font-medium text-slate-700">{label}</span> : null}
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
        <Icon size={18} className="text-slate-400" />
        <input
          name={name}
          value={value}
          onChange={onChange}
          required={required}
          className="w-full bg-transparent outline-none"
        />
      </div>
    </label>
  );
}