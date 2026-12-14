import { StaffMember } from "@/types";
import { FULL_ADMIN_PERMISSIONS, EDITOR_DEFAULT_PERMISSIONS } from "@/lib/permissions";
import { hashPassword } from "@/lib/passwordHash";

let cachedSeedStaff: StaffMember[] | null = null;

/**
 * Server-only initial studio staff seed with scrypt-hashed credentials.
 * Never imported by client components so credentials stay out of public JS bundles.
 */
export function getInitialSeedStaff(): StaffMember[] {
  if (cachedSeedStaff) return cachedSeedStaff;

  const keyurPwd = process.env.SEED_KEYUR_PASSWORD || "keyur@123";
  const niraliPwd = process.env.SEED_NIRALI_PASSWORD || "nirali@123";
  const jaydeepPwd = process.env.SEED_JAYDEEP_PASSWORD || "jaydeep@123";

  cachedSeedStaff = [
    {
      id: "s1",
      name: "Keyur Rao",
      email: "Keyur@rse-edit.com",
      password: hashPassword(keyurPwd),
      role: "admin",
      baseSalary: 0,
      isActive: true,
      isSuperAdmin: true,
      permissions: { ...FULL_ADMIN_PERMISSIONS },
    },
    {
      id: "s2",
      name: "Nirali Dhorajiya",
      email: "nirali@rse-edit.com",
      password: hashPassword(niraliPwd),
      role: "admin",
      baseSalary: 0,
      isActive: true,
      permissions: { ...FULL_ADMIN_PERMISSIONS },
    },
    {
      id: "s3",
      name: "Jaydeep Tank",
      email: "jaydeep@rse-edit.com",
      password: hashPassword(jaydeepPwd),
      role: "editor",
      baseSalary: 0,
      isActive: true,
      permissions: { ...EDITOR_DEFAULT_PERMISSIONS },
    },
  ];
  return cachedSeedStaff;
}
