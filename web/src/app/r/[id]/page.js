import { Suspense } from "react";
import SharedResult from "@/components/SharedResult";

async function ResultById({ params }) {
  const { id } = await params;
  return <SharedResult id={id} />;
}

export default function Page({ params }) {
  return (
    <Suspense fallback={null}>
      <ResultById params={params} />
    </Suspense>
  );
}
