import type { Detection, Settings } from '../shared/types';
import { judge } from './index';
import { decisionKey, renderPlan, ReplacementMap, supportsGeneralization, type Choice, type InlineTransition } from './transform';

export interface HandledRange { type: string; start: number; end: number }
export interface AutomaticAction { detection: Detection; choice: Exclude<Choice, 'keep'> }
export interface AutomaticPlan { text: string; edits: InlineTransition[]; actions: AutomaticAction[] }

/** Build the send-time plan from settings without opening an interactive confirmation UI. */
export function buildAutomaticPlan(
  source: string,
  detections: Detection[],
  settings: Pick<Settings, 'alertLevel' | 'defaultAction'>,
  blocklisted: boolean,
  handled: HandledRange[] = [],
  replacements = new ReplacementMap(),
): AutomaticPlan {
  const actions = detections.flatMap((detection) => {
    const wasHandled = handled.some((range) => range.type === detection.type && detection.start < range.end && range.start < detection.end);
    if (wasHandled || judge(detection, settings.alertLevel, blocklisted) === 'ignore') return [];
    const choice: Exclude<Choice, 'keep'> = settings.defaultAction === 'generalize' && !supportsGeneralization(detection)
      ? 'mask' : settings.defaultAction;
    return [{ detection, choice }];
  });
  const decisions = new Map(actions.map(({ detection, choice }) => [decisionKey(detection), choice]));
  const plan = renderPlan(source, actions.map(({ detection }) => detection), decisions, replacements);
  return { ...plan, actions };
}
