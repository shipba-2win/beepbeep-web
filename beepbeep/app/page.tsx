import { JoinForm } from "@/components/JoinForm";
import { RoomPlate } from "@/components/RoomPlate";
import { Mark } from "@/components/ui/Mark";
import { copy } from "@/lib/copy";

export default function Home() {
  return (
    <main className="h-dvh overflow-y-auto">
      <div className="mx-auto grid min-h-dvh w-full max-w-[1120px] items-center gap-12 px-6 py-12 lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-16">
        <section className="space-y-10">
          <div className="space-y-5">
            <p className="flex items-center gap-2 text-[14px] font-medium">
              <Mark />
              {copy.appName}
            </p>
            <h1 className="text-[28px] font-medium leading-tight">{copy.home.title}</h1>
            <p className="max-w-[44ch] text-[14px] text-text-dim">{copy.home.body}</p>
          </div>
          <JoinForm />
        </section>
        <section className="hidden lg:block">
          <RoomPlate />
        </section>
      </div>
    </main>
  );
}
