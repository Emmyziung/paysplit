import { CustomerShellSkeleton } from "../../../features/customer/customer-shell";
import { InboxSkeleton, NotificationsView } from "../../../features/notifications/inbox-view";

export default function LoadingNotifications() {
  return <CustomerShellSkeleton page="notifications" fill>
    <NotificationsView filter="all"><InboxSkeleton /></NotificationsView>
  </CustomerShellSkeleton>;
}
