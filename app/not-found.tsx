import { EmptyState } from "./ui";
export default function NotFound() {
  return <EmptyState title="This record could not be found" description="It may have been removed, or the address may be incomplete. Search your records or return to the overview." href="/search" action="Search finance records" />;
}
