import CustomCalendarPage from '@/components/calendar/custom-calendar-page';

export default async function AdminCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  return <CustomCalendarPage embedded openOn={date} />;
}
