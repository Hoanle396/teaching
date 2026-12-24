import { cookies } from "next/headers";
import { INSPECTOR_COOKIE, isInspector } from "../../lib/access";
import { Enter } from "../enter";
import "../study.css";
import { Inspector } from "./inspector";

export default async function Page() {
  return isInspector((await cookies()).get(INSPECTOR_COOKIE)?.value) ? <Inspector /> : <Enter title="Phòng thanh tra" label="Mã thanh tra" />;
}
