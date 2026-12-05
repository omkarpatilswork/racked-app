import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How to use Racked",
  description: "The 30-second tour: log a set, climb the boards, win prizes, share with the gym and put Racked on your home screen.",
};

export default function TourLayout({ children }: { children: React.ReactNode }) {
  return children;
}
