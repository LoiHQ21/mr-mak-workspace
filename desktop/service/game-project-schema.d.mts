export type GameStatus = 'idea' | 'developing' | 'pending' | 'released' | 'archived';
export type GamePlatform = 'windows' | 'macos' | 'linux' | 'web' | 'android' | 'ios' | 'switch' | 'playstation' | 'xbox' | 'vr';
export interface GameDetails { title: string; genres: string[]; platforms: GamePlatform[]; description?: string }
export interface GameStatusChange { status: GameStatus; reason?: string; note?: string; lesson?: string }
export interface GameHistoryEntry extends GameStatusChange { at: string }
export interface GameProject extends GameDetails {
  format: 'game-project'; version: 1; status: GameStatus; history: GameHistoryEntry[];
}
export const GAME_FORMAT: 'game-project';
export const GAME_VERSION: 1;
export const GAME_FILE: string;
export const GDD_FILE: string;
export const GAME_MAX_BYTES: number;
export const GAME_MAX_HISTORY: number;
export const GAME_MAX_GENRES: number;
export const gameStatuses: GameStatus[];
export const gameStatusLabels: Record<GameStatus, string>;
export const startStatuses: GameStatus[];
export const gamePlatforms: { id: GamePlatform; label: string }[];
export const statusReasons: Record<'pending' | 'archived', { id: string; label: string }[]>;
export function reasonLabel(status: GameStatus, reason?: string): string | undefined;
export function validateDetails(value: unknown): GameDetails;
export function validateStatusChange(value: unknown): GameStatusChange;
export function validateGame(value: unknown): GameProject;
export function currentStatusEntry(game: GameProject): GameHistoryEntry | undefined;
export function platformLabel(id: string): string;
export function gddTemplate(game: GameDetails): string;
