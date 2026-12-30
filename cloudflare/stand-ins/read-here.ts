import { createLocalTime } from '../../domain/time.ts';
import type { CalendarEvent } from '../../server/features/planning/calendar-events.ts';

interface Question {
  what: string;
  zone?: string;
  args: any[];
}

const WITHOUT_ZONE =
  /^((?:DTSTART|DTEND|RECURRENCE-ID|EXDATE|RDATE)(?![^:\r\n]*(?:TZID|VALUE=DATE(?!-)))[^:\r\n]*):(?=[\dT,]+\r?$)/gim;

export async function readHere(question: Question) {
  const { answer } = await import('../../server/jobs/child-process.ts');
  const { what, zone, args } = question;
  if (what !== 'calendar' || !zone || zone === 'UTC') {
    return answer(question as any);
  }

  const [calendar, ...others] = args;
  const inZone = calendar.replace(WITHOUT_ZONE, `$1;TZID=${zone}:`);
  const reply = await answer({ ...question, args: [inZone, ...others] } as any);
  return { ...reply, value: (reply.value as CalendarEvent[] | undefined)?.map(moveToZone) };
}

function moveToZone(event: CalendarEvent): CalendarEvent {
  return event.allDay ? { ...event, at: toMidnight(event.at), end: toMidnight(event.end) } : event;
}

function toMidnight(time: number) {
  const day = new Date(time);
  return createLocalTime(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
}
