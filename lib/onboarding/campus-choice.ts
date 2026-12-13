import { toHHMM, type TimeOption } from '@/lib/time-options';
import { routesToCampus } from '@/lib/public/campus-routes';

type Named = { id: string; name: string };
type Group = { id: string; university: string };

/** The campus's only department, so nobody has to pick from a list of one. */
export function onlyDepartment(university: string, groups: Group[]) {
  const mine = groups.filter((group) => group.university === university);
  return mine.length === 1 ? mine[0].id : '';
}

/** The campus a route goes to, when its name leaves no doubt. */
export function campusForRoute(route: Named, universities: string[]) {
  const matches = universities.filter((university) => routesToCampus(university, [route]).length > 0);
  return matches.length === 1 ? matches[0] : '';
}

/** Keep the route if it goes to the new campus (or we can't tell); pick it when there's only one. */
export function routeForCampus(university: string, currentRouteId: string, routes: Named[]) {
  const mine = routesToCampus(university, routes);
  if (!mine.length || mine.some((route) => route.id === currentRouteId)) return currentRouteId;
  return mine.length === 1 ? mine[0].id : '';
}

/** A saved time that this campus doesn't offer counts as not chosen. */
export function allowedTime(value: string, options: TimeOption[]) {
  const time = toHHMM(value);
  return !options.length || options.some((option) => toHHMM(option.time_value) === time) ? time : '';
}
