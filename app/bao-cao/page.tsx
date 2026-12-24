import { cookies } from "next/headers";
import { COOKIE, hasAccess, INSPECTOR_COOKIE, isInspector } from "../../lib/access";
import { Enter } from "../enter";
import "../study.css";
import { ReportView } from "./report";

export default async function Page() {
  const jar = await cookies();
  return hasAccess(jar.get(COOKIE)?.value) || isInspector(jar.get(INSPECTOR_COOKIE)?.value) ? <ReportView /> : <Enter />;
}
