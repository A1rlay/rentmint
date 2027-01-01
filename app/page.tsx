import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";
import LandingPage from "@/app/_components/landing-page";

export const metadata: Metadata = {
  title: "RentMind · Quién te debe, cuánto y desde cuándo",
  description:
    "Para quien cobra rentas, autos a crédito o terrenos: a quién cobrarle hoy, recordatorios por WhatsApp y recibos en PDF.",
};

export default async function Home() {
  const session = await getSession();
  if (session) redirect("/dashboard");

  return <LandingPage />;
}
