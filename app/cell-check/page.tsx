import type { Metadata } from "next";
import { Planned } from "@/components/ui/Planned";

export const metadata: Metadata = { title: "Cell line check" };

export default function CellCheck() {
  return (
    <Planned title="Cell line check">
      <p>Before an experiment, search a cell line by name or catalogue number (ATCC, DSMZ, ECACC, JCRB, RIKEN) and see its status in the ICLAC v14 register and in Cellosaurus.</p>
    </Planned>
  );
}
