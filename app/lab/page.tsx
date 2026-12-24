import { notFound } from "next/navigation";
import "./lab.css";
import { Lab } from "./lab";

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Lab />;
}
