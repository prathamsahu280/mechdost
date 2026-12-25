/**
 * Whose admin this is: the account of the person in front of it, for what the console keeps per person (how they like to read it,
 * the reports of the last two minutes). The shell says it while it draws, before anything inside asks for data.
 */
let person = '';

export function bindAdminPerson(id: string | null): void {
  person = id ?? '';
}
export const adminPerson = (): string => person;
