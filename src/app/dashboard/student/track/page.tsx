'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import DashboardLayout from '@/src/components/dashboard/DashboardLayout';
import StudentSidebar from '@/src/components/dashboard/StudentSidebar';
import ComplaintAttachments from '@/src/components/dashboard/ComplaintAttachments';
import { auth, db, functions, type ComplaintAttachment } from '@/src/lib/firebase';
import {
  Search,
  AlertTriangle,
  Clock3,
  CircleCheckBig,
  FileText,
  ArrowRight,
  XCircle,
} from 'lucide-react';

type ComplaintItem = {
  id: string;
  title?: string;
  description?: string;
  category?: string;
  status?: string;
  createdAt?: {
    seconds?: number;
    nanoseconds?: number;
  } | null;
  response?: string;
  attachments?: ComplaintAttachment[];
};

type AnonymousTrackingResult = {
  complaintId: string;
  title: string;
  description: string;
  category: string;
  status: string;
  response: string;
  rejectionReason?: string;
  createdAtMs: number | null;
  attachments: ComplaintAttachment[];
};

type Step = 'pending' | 'inprogress' | 'responded' | 'resolved' | 'rejected' | 'ignored';

function normalizeStatus(status?: string, response?: string): Step {
  const value = (status || 'pending').toLowerCase();

  if (value.includes('ignore')) return 'ignored';
  if (value.includes('reject')) return 'rejected';
  if (value.includes('resolve')) return 'resolved';
  if (value.includes('respond') || response?.trim()) return 'responded';
  if (value.includes('progress') || value.includes('ongoing') || value.includes('working'))
    return 'inprogress';
  return 'pending';
}

function formatDateTime(createdAt?: ComplaintItem['createdAt']) {
  if (!createdAt?.seconds) return 'Just now';

  const date = new Date(createdAt.seconds * 1000);
  return `${date.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })} · ${date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function TrackLine({ status, response }: { status?: string; response?: string }) {
  const step = normalizeStatus(status, response);

  if (step === 'rejected' || step === 'ignored') {
    const closedLabel = step === 'ignored' ? 'Ignored' : 'Rejected';
    return (
      <div className="mt-5">
        <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-red-600">
          <span>{closedLabel}</span>
          <span>Closed</span>
        </div>
        <div className="relative h-2 rounded-full bg-red-500">
          <div className="absolute inset-0 rounded-full bg-red-500" />
        </div>
        <div className="mt-3 flex items-center gap-2 text-sm font-medium text-red-600">
          <XCircle size={16} />
          {step === 'ignored'
            ? 'Complaint was marked as ignored.'
            : 'Complaint was rejected.'}
        </div>
      </div>
    );
  }

  const steps = [
    { key: 'pending' as const, label: 'Pending', color: 'bg-yellow-400', text: 'text-yellow-700' },
    { key: 'inprogress' as const, label: 'In Progress', color: 'bg-orange-500', text: 'text-orange-700' },
    { key: 'responded' as const, label: 'Responded', color: 'bg-blue-500', text: 'text-blue-700' },
    { key: 'resolved' as const, label: 'Resolved', color: 'bg-green-500', text: 'text-green-700' },
  ];
  const activeIndex = steps.findIndex((item) => item.key === step);

  return (
    <div className="mt-5">
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide">
        {steps.map((item, index) => (
          <span
            key={item.key}
            className={index <= activeIndex ? item.text : 'text-slate-400'}
          >
            {item.label}
          </span>
        ))}
      </div>

      <div
        role="progressbar"
        aria-label={`Complaint progress: ${steps[activeIndex]?.label || 'Pending'}`}
        aria-valuemin={0}
        aria-valuemax={steps.length - 1}
        aria-valuenow={activeIndex}
        className="mt-3 grid grid-cols-4 gap-1.5 sm:gap-2"
      >
        {steps.map((item, index) => (
          <StepBlock
            key={item.key}
            label={item.label}
            active={index <= activeIndex}
            color={item.color}
            text={item.text}
          />
        ))}
      </div>

      <div className="mt-4 flex items-center gap-2 text-sm font-medium text-slate-600">
        {step === 'pending' && (
          <>
            <Clock3 size={16} className="text-yellow-500" />
            <span>Waiting for staff to review.</span>
          </>
        )}
        {step === 'inprogress' && (
          <>
            <AlertTriangle size={16} className="text-orange-500" />
            <span>Staff is working on it.</span>
          </>
        )}
        {step === 'responded' && (
          <>
            <CircleCheckBig size={16} className="text-blue-500" />
            <span>Staff has responded. Check the feedback below.</span>
          </>
        )}
        {step === 'resolved' && (
          <>
            <CircleCheckBig size={16} className="text-green-500" />
            <span>Complaint has been resolved.</span>
          </>
        )}
      </div>
    </div>
  );
}

function StepBlock({
  label,
  active,
  color,
  text,
}: {
  label: string;
  active: boolean;
  color: string;
  text: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
          active ? `${color} border-transparent` : 'border-slate-300 bg-white'
        }`}
      />
      <div className="h-1 w-full rounded-full bg-slate-200">
        <div
          className={`h-1 rounded-full transition-all ${
            active ? color : 'bg-slate-200'
          }`}
        />
      </div>
      <span className={`text-xs font-semibold ${active ? text : 'text-slate-400'}`}>
        {label}
      </span>
    </div>
  );
}

export default function TrackComplaintPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [trackingCode, setTrackingCode] = useState('');
  const [anonymousComplaint, setAnonymousComplaint] =
    useState<AnonymousTrackingResult | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);

  async function handleAnonymousLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTrackingError(null);
    setAnonymousComplaint(null);
    setTrackingLoading(true);

    try {
      const lookup = httpsCallable<{ code: string }, AnonymousTrackingResult>(
        functions,
        'lookupAnonymousComplaint'
      );
      const result = await lookup({ code: trackingCode.trim() });
      setAnonymousComplaint(result.data);
    } catch (error) {
      console.error('Could not look up anonymous complaint:', error);
      setTrackingError(
        error instanceof Error ? error.message : 'Could not find a complaint for that code.'
      );
    } finally {
      setTrackingLoading(false);
    }
  }

  useEffect(() => {
    let unsubscribeComplaints: Unsubscribe | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace('/signin');
        return;
      }

      const userSnap = await getDoc(doc(db, 'users', user.uid));
      if (!userSnap.exists()) {
        router.replace('/signin');
        return;
      }

      const userData = userSnap.data();
      if (userData.role === 'staff' || userData.role === 'admin') {
        router.replace('/dashboard/staff');
        return;
      }

      if (userData.role !== 'student') {
        router.replace('/signin');
        return;
      }

      const q = query(
        collection(db, 'complaints'),
        where('reporterId', '==', user.uid)
      );

      unsubscribeComplaints = onSnapshot(
        q,
        (snapshot) => {
          const items = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              title: data.title || data.complaintTitle || '',
              description: data.description || '',
              category: data.category || '',
              status: data.status || 'Pending',
              createdAt: data.createdAt || null,
              response: data.response || data.rejectionReason || '',
              attachments: Array.isArray(data.attachments)
                ? data.attachments.filter(
                    (attachment): attachment is ComplaintAttachment =>
                      typeof attachment?.name === 'string' &&
                      typeof attachment?.path === 'string' &&
                      typeof attachment?.contentType === 'string'
                  )
                : [],
            };
          });

          setComplaints(
            items.sort(
              (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
            )
          );
          setLoading(false);
        },
        (error) => {
          console.error('Could not load student complaints:', error);
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeComplaints) unsubscribeComplaints();
    };
  }, [router]);

  const stats = useMemo(() => {
    return {
      total: complaints.length,
      pending: complaints.filter((c) => normalizeStatus(c.status, c.response) === 'pending').length,
      progress: complaints.filter((c) => normalizeStatus(c.status, c.response) === 'inprogress').length,
      responded: complaints.filter((c) => normalizeStatus(c.status, c.response) === 'responded').length,
      resolved: complaints.filter((c) => normalizeStatus(c.status, c.response) === 'resolved').length,
      closed: complaints.filter((c) => {
        const status = normalizeStatus(c.status, c.response);
        return status === 'rejected' || status === 'ignored';
      }).length,
    };
  }, [complaints]);

  if (loading) {
    return (
      <DashboardLayout title="Track Complaints" sidebar={<StudentSidebar />}>
        <p className="text-lg font-medium text-slate-600">Loading complaint tracker...</p>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="Track Complaints" sidebar={<StudentSidebar />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="rounded-3xl bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Track Complaints</h1>
              <p className="mt-1 text-slate-600">
                Follow your named complaints or use a private code for an anonymous complaint.
              </p>
            </div>

            <Link
              href="/dashboard/student/complaints"
              className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <FileText size={16} />
              My Complaints
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-6">
          <StatCard icon={FileText} label="Total" value={stats.total} />
          <StatCard icon={Clock3} label="Pending" value={stats.pending} />
          <StatCard icon={AlertTriangle} label="In Progress" value={stats.progress} />
          <StatCard icon={CircleCheckBig} label="Responded" value={stats.responded} />
          <StatCard icon={CircleCheckBig} label="Resolved" value={stats.resolved} />
          <StatCard icon={XCircle} label="Closed" value={stats.closed} />
        </div>

        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Track an anonymous complaint</h2>
          <p className="mt-1 text-sm text-slate-600">
            Enter the private tracking code shown when you submitted the complaint.
          </p>
          <form onSubmit={handleAnonymousLookup} className="mt-4 flex flex-col gap-3 sm:flex-row">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Anonymous tracking code</span>
              <input
                value={trackingCode}
                onChange={(event) => setTrackingCode(event.target.value)}
                placeholder="XXXX-XXXX-XXXX-XXXX"
                required
                className="w-full rounded-xl border border-slate-300 px-4 py-3 uppercase tracking-wider outline-none focus:border-blue-500"
              />
            </label>
            <button
              type="submit"
              disabled={trackingLoading}
              className="rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {trackingLoading ? 'Checking...' : 'Track'}
            </button>
          </form>

          {trackingError ? (
            <p role="alert" className="mt-3 break-words text-sm text-red-700">
              {trackingError}
            </p>
          ) : null}

          {anonymousComplaint ? (
            <article className="mt-5 rounded-2xl border border-violet-100 bg-violet-50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900">
                    {anonymousComplaint.title || 'Anonymous complaint'}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {anonymousComplaint.category || 'General'} · Anonymous
                  </p>
                </div>
                <StatusTag status={normalizeStatus(
                  anonymousComplaint.status,
                  anonymousComplaint.response || anonymousComplaint.rejectionReason
                )} />
              </div>
              <TrackLine
                status={anonymousComplaint.status}
                response={anonymousComplaint.response || anonymousComplaint.rejectionReason}
              />
              {anonymousComplaint.response || anonymousComplaint.rejectionReason ? (
                <div className="mt-4 rounded-xl bg-white p-4">
                  <h4 className="font-semibold text-slate-900">
                    {anonymousComplaint.status.toLowerCase().includes('reject')
                      ? 'Staff feedback'
                      : 'Staff response'}
                  </h4>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                    {anonymousComplaint.response || anonymousComplaint.rejectionReason}
                  </p>
                </div>
              ) : null}
              {anonymousComplaint.attachments.length ? (
                <div className="mt-4 rounded-xl bg-white p-4">
                  <h4 className="mb-2 font-semibold text-slate-900">Attachments</h4>
                  <ComplaintAttachments
                    complaintId={anonymousComplaint.complaintId}
                    attachments={anonymousComplaint.attachments}
                  />
                </div>
              ) : null}
            </article>
          ) : null}
        </section>

        <div className="rounded-3xl border border-slate-100 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-lg font-bold text-slate-900">Complaint Tracker</h2>
          </div>

          {complaints.length === 0 ? (
            <div className="p-10 text-center text-slate-500">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <Search size={24} />
              </div>
              <p className="text-lg font-medium text-slate-700">No complaints found.</p>
              <p className="mt-1 text-sm">
                Submit a complaint first, then track its progress here.
              </p>
            </div>
          ) : (
            <div className="space-y-4 p-5">
              {complaints.map((item) => {
                const step = normalizeStatus(item.status, item.response);
                return (
                  <article
                    key={item.id}
                    className="rounded-3xl border border-slate-100 bg-slate-50 p-5 shadow-sm"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <h3 className="truncate text-lg font-bold text-slate-900">
                          {item.title || 'Untitled Complaint'}
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          {item.category ? `Category: ${item.category}` : 'No category'}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          Submitted: {formatDateTime(item.createdAt)}
                        </p>
                      </div>

                      <StatusTag status={step} />
                    </div>

                    {item.description ? (
                      <p className="mt-4 text-sm leading-6 text-slate-600">
                        {item.description}
                      </p>
                    ) : null}

                    <TrackLine status={item.status} response={item.response} />

                    <div className="mt-4 rounded-2xl border border-blue-100 bg-white p-4">
                      <h4 className="font-semibold text-slate-900">
                        {step === 'rejected' ? 'Staff feedback' : 'Staff response'}
                      </h4>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                        {item.response || 'No feedback from staff yet.'}
                      </p>
                    </div>

                    {item.attachments?.length ? (
                      <div className="mt-4 rounded-2xl border border-slate-100 bg-white p-4">
                        <h4 className="mb-2 font-semibold text-slate-900">Attachments</h4>
                        <ComplaintAttachments
                          complaintId={item.id}
                          attachments={item.attachments}
                        />
                      </div>
                    ) : null}

                    <div className="mt-5 flex items-center justify-end">
                      <Link
                        href={`/dashboard/student/complaints/${item.id}`}
                        className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-100"
                      >
                        View details <ArrowRight size={16} />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

function StatusTag({ status }: { status: Step }) {
  if (status === 'pending') {
    return (
      <span className="rounded-full bg-yellow-100 px-3 py-1 text-xs font-semibold text-yellow-700">
        Pending
      </span>
    );
  }

  if (status === 'inprogress') {
    return (
      <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">
        In Progress
      </span>
    );
  }

  if (status === 'resolved') {
    return (
      <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
        Resolved
      </span>
    );
  }

  if (status === 'responded') {
    return (
      <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
        Responded
      </span>
    );
  }

  if (status === 'ignored') {
    return (
      <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
        Ignored
      </span>
    );
  }

  if (status === 'rejected') {
    return (
      <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700">
        Rejected
      </span>
    );
  }

  return (
    <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700">
      Rejected
    </span>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-100 text-blue-600">
          <Icon size={20} />
        </div>
        <div>
          <p className="text-2xl font-bold text-slate-900">{value}</p>
          <p className="text-sm text-slate-500">{label}</p>
        </div>
      </div>
    </div>
  );
}