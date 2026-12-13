import { Suspense } from "react";
import { HostView } from "@/components/HostView";

async function Session({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <HostView code={code.toUpperCase()} />;
}

export default function SessionPage({ params }: PageProps<"/s/[code]">) {
  return (
    <Suspense fallback={<main className="h-dvh" />}>
      <Session params={params} />
    </Suspense>
  );
}
