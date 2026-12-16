import { makeMemoryFeedbackLayer } from "@tdrive/feedback";

export const feedbackCartridge = makeMemoryFeedbackLayer();
export const feedbackLayer = feedbackCartridge.layer;
