import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "RSE | Studio OS",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function OsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
