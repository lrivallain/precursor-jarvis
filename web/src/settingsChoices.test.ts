import { describe, expect, it } from "vitest";
import { chatModelSpec, fittingVoice, parseChatModel, voicesFor, type VoiceOption } from "./settingsChoices";

const voice = (name: string, locale: string, hd = false, label = name): VoiceOption => ({
  name,
  label,
  locale,
  gender: "",
  hd,
});

const VOICES = [
  voice("fr-FR-DeniseNeural", "fr-FR", false, "Denise"),
  voice("fr-FR-Remy:DragonHDLatestNeural", "fr-FR", true, "Rémy"),
  voice("en-US-AvaNeural", "en-US", false, "Ava"),
];

describe("chat model", () => {
  it("reads and writes provider/model/effort", () => {
    expect(parseChatModel("github_copilot/gpt-5/low")).toEqual({ provider: "github_copilot", model: "gpt-5", effort: "low" });
    expect(chatModelSpec({ provider: "github_copilot", model: "gpt-5", effort: "" })).toBe("github_copilot/gpt-5");
  });

  it("treats an empty or partial choice as the app's default", () => {
    expect(parseChatModel("")).toEqual({ provider: "", model: "", effort: "" });
    expect(chatModelSpec({ provider: "github_copilot", model: "", effort: "low" })).toBe("");
  });
});

describe("voices", () => {
  it("lists a language's voices, HD first", () => {
    expect(voicesFor(VOICES, "fr-fr").map((v) => v.label)).toEqual(["Rémy", "Denise"]);
  });

  it("keeps a voice that fits and switches one that doesn't", () => {
    expect(fittingVoice("fr-FR-DeniseNeural", VOICES, "fr-FR", [])).toBe("fr-FR-DeniseNeural");
    expect(fittingVoice("fr-FR-DeniseNeural", VOICES, "en-US", [])).toBe("en-US-AvaNeural");
    expect(fittingVoice("marin", VOICES, "en-US", ["marin"])).toBe("marin");
  });

  it("leaves the voice alone when the language has none", () => {
    expect(fittingVoice("fr-FR-DeniseNeural", VOICES, "de-DE", [])).toBe("fr-FR-DeniseNeural");
  });
});
