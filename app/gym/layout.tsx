import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "The gym",
  description: "Photos, plans and prices, amenities and the coaches at the gym, on Racked.",
};

export default function GymLayout({ children }: { children: React.ReactNode }) {
  return children;
}
