import { rejectUnlessInspector } from "../../../lib/access";
import { live } from "../../../lib/live";
import { store } from "../../../lib/store";

export type InspectRow = ReturnType<typeof store.all>[number] & { online: boolean; ref: string };

export async function GET(request: Request) {
  const rejected = rejectUnlessInspector(request);
  if (rejected) return rejected;
  const id = new URL(request.url).searchParams.get("id");
  const rows = id ? [store.get(id)].filter((r) => r !== null) : store.all(60);
  // Mã riêng của em không cần cho thanh tra, và ai có mã đó thì giả làm em được.
  return Response.json({ sessions: rows.map((r) => ({ ...r, student: "", ref: store.ref(r.student), online: live.online(r.id, "student") > 0 })) });
}
