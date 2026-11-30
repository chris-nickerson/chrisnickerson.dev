import { profile } from "./profile";
import type { PlaceId } from "./places";

export const placeContent: Record<
  PlaceId,
  {
    title: string;
    subtitle: string;
    copy: string;
    action: string;
  }
> = {
  memory: {
    title: "The field station",
    subtitle: "A little about me",
    copy: "Growing up in New Jersey, studying aerospace, and how I found my way to WRITER.",
    action: "Read about me",
  },
  workshop: {
    title: "The workshop",
    subtitle: "Things I’ve built",
    copy: "The harness behind WRITER Agent, two iOS apps, and the tools I build for my own work.",
    action: "Explore my work",
  },
  dock: {
    title: "The quiet dock",
    subtitle: "Away from the keyboard",
    copy: "A bit about airplanes and where Taylor and I have been lately.",
    action: "Read more",
  },
};

/** One paragraph per blank-line-separated block, as plain text: markup in the profile shows literally. */
export function renderParagraphs(host: HTMLElement, value: string) {
  host.replaceChildren();
  for (const text of value.trim().split(/\n\s*\n/)) {
    const p = document.createElement("p");
    p.textContent = text.trim();
    host.append(p);
  }
}
function renderLinks(host: HTMLElement) {
  const icon = document.querySelector<HTMLTemplateElement>(
    "#outbound-link-icon",
  )!;
  host.replaceChildren();
  for (const { label, url } of profile.links) {
    const row = document.createElement("a");
    const title = document.createElement("span");
    title.textContent = label;
    row.append(title, icon.content.cloneNode(true));
    row.href = url;
    row.target = "_blank";
    row.rel = "noopener noreferrer";
    host.append(row);
  }
}
export function populateProfile() {
  document.getElementById("bio")!.textContent = profile.oneLineBio;
  renderParagraphs(document.getElementById("about-personal")!, profile.aboutMe);
  renderLinks(document.getElementById("contact-links")!);
}

export function renderStory(id: PlaceId) {
  const content = placeContent[id];
  document.getElementById("story-kicker")!.textContent = content.title;
  document.getElementById("story-heading")!.textContent =
    `${content.subtitle}.`;
  const body = document.getElementById("story-body")!;
  body.replaceChildren();
  if (id === "memory") {
    const bio = document.createElement("p");
    bio.className = "bio";
    bio.textContent = profile.oneLineBio;
    const copy = document.createElement("div");
    copy.className = "personal-copy";
    renderParagraphs(copy, profile.aboutMe);
    body.append(bio, copy);
  } else if (id === "workshop") {
    const template =
      document.querySelector<HTMLTemplateElement>("#workshop-stories")!;
    body.append(template.content.cloneNode(true));
  } else {
    renderParagraphs(body, profile.personalNotes);
    const photos = document.querySelector<HTMLTemplateElement>("#trip-photos")!;
    const links = document.createElement("div");
    links.className = "contact-links";
    renderLinks(links);
    body.append(photos.content.cloneNode(true), links);
  }
  document.getElementById("story-visit")!.textContent =
    `Fly to ${content.title.toLowerCase()}`;
}
