import { auth, currentUser } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { neonPool } from '@/src/lib/neon';

type ClerkRole = 'student' | 'staff' | 'admin';

function isClerkRole(value: unknown): value is ClerkRole {
  return value === 'student' || value === 'staff' || value === 'admin';
}

export async function POST() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to sync your profile.' }, { status: 401 });
  }

  const clerkUser = await currentUser();
  if (!clerkUser) {
    return NextResponse.json({ error: 'Clerk user not found.' }, { status:404 });
  }

  const publicRole = clerkUser.publicMetadata?.role;
  const metadataRole = isClerkRole(publicRole) ? publicRole : null;
  const email =
    clerkUser.primaryEmailAddress?.emailAddress ||
    clerkUser.emailAddresses.find((address) => address.id === clerkUser.primaryEmailAddressId)
      ?.emailAddress ||
    '';
  const fullName =
    [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim() ||
    clerkUser.username ||
    '';

  const client = await neonPool.connect();
  try {
    const existing = await client.query(
      'SELECT role FROM app_users WHERE id = $1 OR legacy_firebase_uid = $1',
      [userId]
    );
    const existingRole = isClerkRole(existing.rows[0]?.role)
      ? existing.rows[0].role
      : null;
    const role = metadataRole || existingRole || 'student';

    const result = await client.query(
      `
        INSERT INTO app_users (
          id,
          legacy_firebase_uid,
          email,
          full_name,
          role,
          created_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, now(), now())
        ON CONFLICT (id)
        DO UPDATE SET
          email = EXCLUDED.email,
          full_name = CASE
            WHEN app_users.full_name = '' THEN EXCLUDED.full_name
            ELSE app_users.full_name
          END,
          role = CASE
            WHEN EXCLUDED.role = 'admin' THEN 'admin'
            WHEN app_users.role = 'staff' OR app_users.role = 'admin' THEN app_users.role
            ELSE EXCLUDED.role
          END,
          updated_at = now()
        RETURNING id, email, full_name, role, department, level, matric_number, phone_number
      `,
      [userId, userId, email, fullName, role]
    );

    return NextResponse.json({ user: result.rows[0] });
  } finally {
    client.release();
  }
}
