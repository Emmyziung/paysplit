import { ScreenState } from "../../components/ui/screen-state";

export default function AdminNotFound() {
  return <ScreenState kind="not-found" page back={{ href: "/admin", label: "Back to admin" }} />;
}
