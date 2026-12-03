'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { httpsCallable } from 'firebase/functions';
import { functions, type ComplaintAttachment } from '@/src/lib/firebase';

export default function ComplaintAttachments({
  complaintId,
  attachments,
}: {
  complaintId: string;
  attachments: ComplaintAttachment[];
}) {
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function downloadAttachment(attachment: ComplaintAttachment) {
    setDownloading(attachment.path);
    setError(null);

    try {
      const getAttachmentUrl = httpsCallable<
        { complaintId: string; path: string },
        { url: string }
      >(functions, 'getComplaintAttachmentUrl');
      const result = await getAttachmentUrl({
        complaintId,
        path: attachment.path,
      });
      const link = document.createElement('a');
      link.href = result.data.url;
      link.download = attachment.name;
      link.target = '_blank';
      link.rel = 'noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (downloadError) {
      console.error('Unable to download complaint attachment:', downloadError);
      setError(
        downloadError instanceof Error
          ? downloadError.message
          : 'Unable to download this attachment.'
      );
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div>
      <ul className="space-y-2">
        {attachments.map((attachment) => (
          <li key={attachment.path}>
            <button
              type="button"
              onClick={() => downloadAttachment(attachment)}
              disabled={downloading !== null}
              className="inline-flex max-w-full items-center gap-2 break-all text-left font-medium text-blue-700 hover:underline disabled:opacity-60"
            >
              <Download size={16} className="shrink-0" />
              {downloading === attachment.path ? 'Downloading...' : attachment.name}
            </button>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-2 break-words text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
