import { ScreenState } from "../components/ui/screen-state";

export default function NotFound() {
  return <ScreenState kind="not-found" page back={{ href: "/", label: "Back to home" }} />;
}
