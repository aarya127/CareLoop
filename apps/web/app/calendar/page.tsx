import CustomCalendarPage from '@/components/calendar/custom-calendar-page';

export default async function Calendar({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  return <CustomCalendarPage openOn={date} />;
}
