import { addDays, type MealType } from "@calorie-tracker/shared";

export const mealLabels: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
};

/** Whole numbers stay whole; macros show at most one decimal. */
export const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });

/** What was typed, tidied for a title: trimmed, one space between words, first letter capitalised. */
export function mealTitle(text: string): string {
  const t = text.trim().replace(/\s+/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** "12:32 PM" in the phone's own time zone. */
export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/** "today", "yesterday", "last Sun" within a week, else "Nov 28". */
export function whenLabel(date: string, today: string): string {
  if (date === today) return "today";
  if (date === addDays(today, -1)) return "yesterday";
  if (date > addDays(today, -7)) return `last ${weekday.format(utc(date))}`;
  return monthDay.format(utc(date));
}

/** The phone's current local time as HH:MM (24h), for picking which meal's usuals to offer. */
export function nowHHMM(now = new Date()): string {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

// First match wins, so more specific words come before general ones ("burrito bowl" before "bowl").
const EMOJI: Array<[RegExp, string]> = [
  [/\b(burrito|wrap)/, "🌯"],
  [/\b(taco|quesadilla|nacho)/, "🌮"],
  [/\b(sandwich|club|sub|blt|panini|hoagie)/, "🥪"],
  [/\b(burger|cheeseburger)/, "🍔"],
  [/\b(pizza)/, "🍕"],
  [/\b(sushi|poke|sashimi|roll)/, "🍣"],
  [/\b(salmon|tuna|fish|cod|tilapia|shrimp)/, "🐟"],
  [/\b(ramen|pho|noodle)/, "🍜"],
  [/\b(pasta|spaghetti|lasagna|mac)/, "🍝"],
  [/\b(curry|tikka|masala|stew|chili)/, "🍛"],
  [/\b(soup)/, "🍲"],
  [/\b(salad|caesar|greens)/, "🥗"],
  [/\b(steak|beef)/, "🥩"],
  [/\b(chicken|wings?|nugget|turkey)/, "🍗"],
  [/\b(egg|omelet|omelette)/, "🍳"],
  [/\b(pancake|waffle|french toast)/, "🥞"],
  [/\b(bagel)/, "🥯"],
  [/\b(toast|bread|croissant|muffin)/, "🍞"],
  [/\b(oat|oatmeal|cereal|granola|porridge)/, "🥣"],
  [/\b(yogurt|yoghurt|parfait)/, "🥛"],
  [/\b(smoothie|shake)/, "🥤"],
  [/\b(coffee|latte|espresso|cappuccino)/, "☕"],
  [/\b(tea)\b/, "🍵"],
  [/\b(beer)/, "🍺"],
  [/\b(wine)/, "🍷"],
  [/\b(cookie|biscuit)/, "🍪"],
  [/\b(cake|cupcake|brownie)/, "🍰"],
  [/\b(ice cream|gelato)/, "🍨"],
  [/\b(chocolate|candy)/, "🍫"],
  [/\b(chips|crisps|fries)/, "🍟"],
  [/\b(popcorn)/, "🍿"],
  [/\b(apple)/, "🍎"],
  [/\b(banana)/, "🍌"],
  [/\b(berries|strawberr|blueberr)/, "🍓"],
  [/\b(orange|clementine)/, "🍊"],
  [/\b(nuts?|almond|peanut)/, "🥜"],
  [/\b(cheese)/, "🧀"],
  [/\b(rice|bowl)/, "🍚"],
];

/** A food emoji for a meal's text, or a plate when nothing matches. */
export function foodEmoji(text: string): string {
  const t = text.toLowerCase();
  return EMOJI.find(([re]) => re.test(t))?.[1] ?? "🍽️";
}
