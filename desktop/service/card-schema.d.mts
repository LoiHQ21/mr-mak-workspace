export type CardTemplate = 'gallery' | 'research' | 'board';
export type CardStatus = 'idea' | 'in-progress' | 'review' | 'done';
export interface CardItem {
  id: string; title: string; body?: string; image?: string; alt?: string;
  prompt?: string; url?: string; linkLabel?: string; status?: CardStatus;
  /** Board stage ID. A task without one belongs to the first stage. */
  stage?: string;
}
export interface CardStage { id: string; name: string }
export interface CardDocument {
  format: 'mrmak-card'; version: 1; template: CardTemplate;
  title: string; summary?: string; stages?: CardStage[]; items: CardItem[];
}
export const CARD_FORMAT: 'mrmak-card';
export const CARD_VERSION: 1;
export const CARD_MAX_BYTES: number;
export const CARD_MAX_ITEMS: number;
export const CARD_MAX_STAGES: number;
export function defaultBoardStages(): CardStage[];
export function stageOf(document: CardDocument, item: CardItem): CardStage | undefined;
export const cardTemplates: CardTemplate[];
export const cardStatuses: CardStatus[];
export function localCardPath(value: unknown): boolean;
export function validateCard(value: unknown): CardDocument;
export function validateCardDraft(value: unknown): CardDocument;
export function cardSourceUrl(value: unknown): string | undefined;
export function cardText(value: CardDocument): string;
