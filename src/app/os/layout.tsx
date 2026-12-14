import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "RSE | OS - Studio Production",
  manifest: "/manifest-os.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "RSE OS",
  },
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function OsLayout({ children }: { children: React.ReactNode }) {
  return <div lang="gu">{children}</div>;
}
