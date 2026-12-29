/**
 * Home's quick-ask chips: UI copy matched to the user's saved contacts by name. The API turns the goal
 * into the plan (it returns the prototype's exact plans for these). `{user}` is the user's name.
 */
export const PRESETS = [
  { contact: 'Ganesh Medicals', chip: 'Check medicine stock', goal: 'Ask if Dolo 650 is in stock, whether they can deliver to Anna Nagar before 7 PM, and the price.' },
  { contact: 'Spice Route Kitchen', chip: 'Book a table', goal: 'Book a table for 4 this Saturday at 8 PM under {user}. Anything up to 9 PM is fine.' },
  { contact: 'Amma', chip: 'Remind Amma', goal: "Remind Amma about Thursday's 11 AM clinic appointment and ask if she needs a ride." },
] as const;

export const presetGoal = (goal: string, user: string) => goal.replace(/\{user\}/g, user);

/** What the dictation demo "hears" (no speech recognition in phase 1). */
export const DICTATION = { contact: 'Ganesh Medicals', heard: 'Call Ganesh Medicals and ask if Dolo 650 is in stock and if they can deliver before 7.' };
