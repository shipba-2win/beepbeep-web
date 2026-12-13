import { Suspense } from "react";
import PhoneView from "./PhoneView";

export const metadata = { title: "BeepBeep · Celular" };

export default function PhonePage() {
  return (
    <Suspense>
      <PhoneView />
    </Suspense>
  );
}
