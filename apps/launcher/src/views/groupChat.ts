import { AVATARS, AVATAR_GROUPS, account, avatarImg, isMuted, setMuted, social, timeAgo, type Friend } from "@joanagame/shared";
import { GROUP_MAX, GROUP_NAME_MAX, groupEvent, groups, isAdmin, type Group, type GroupMember } from "@joanagame/shared/groups";
import { link, navigate } from "../app/router";
import { Dialog } from "../components/dialog";
import { h, type Child } from "../components/dom";
import { icon } from "../components/icons";
import { sfx } from "../components/sound";
import { toast } from "../components/toast";
import { act, groupPic, listNames, messageLine, once, pic, profileLink } from "./chatBits";

/**
 * Group chats on the Social page: making a group, its info (name, picture, who's in it, admins),
 * answering an invite, and the groups at the top of the friends list.
 */

const meNow = () => (account.state.status === "signed-in" ? account.state.userId : null);

/** Where a group's chat is. */
export const groupLink = (id: string): string => link(`social/g/${id}`);

/** A picture to start a new group with: one from the "Patterns" or "Robots & fun" packs if there are any. */
const startPic = (): number => {
  const fun = AVATAR_GROUPS.filter(g => /pattern|fun|robot/i.test(g.name)).flatMap(g => g.packs.flatMap(p => p.avatars));
  const from = fun.length ? fun : AVATARS;
  return from[Math.floor(Math.random() * from.length)]!.id;
};

/**
 * Friends to choose from, with a box to find one: ticked rows. `skip`: friends who can't be
 * chosen (already in the group). `room`: how many more can be chosen.
 */
function friendPicker(skip: Set<string>, room: number, onChange: (chosen: string[]) => void): { el: HTMLElement; chosen(): string[] } {
  const chosen = new Set<string>();
  const list = social.state.friends.filter(f => !skip.has(f.id));
  const find = h("input", { type: "search", class: "field gp-find", placeholder: "Find a friend", "aria-label": "Find a friend", autocomplete: "off", spellcheck: "false" });
  const count = h("small", { class: "gp-count", "aria-live": "polite" });
  const rows = h("div", { class: "gp-friends", role: "group", "aria-label": "Friends" });
  const say = () => {
    count.textContent = chosen.size ? `${chosen.size} chosen${room - chosen.size <= 3 ? ` · room for ${Math.max(0, room - chosen.size)} more` : ""}` : `Up to ${room}`;
    for (const r of rows.querySelectorAll<HTMLElement>(".gp-friend")) {
      const on = chosen.has(r.dataset.id!);
      r.setAttribute("aria-checked", String(on));
      r.toggleAttribute("disabled", !on && chosen.size >= room);
    }
    onChange([...chosen]);
  };
  const row = (f: Friend) => h("button", {
    type: "button", class: "gp-friend", role: "checkbox", "aria-checked": "false", "data-id": f.id, "data-name": `${f.display_name} ${f.username}`.toLowerCase(), "data-sfx": "pick",
    onclick: () => {
      if (chosen.has(f.id)) chosen.delete(f.id);
      else if (chosen.size < room) chosen.add(f.id);
      say();
    },
  }, pic(f.pic, 40, f.online), h("span", { class: "gp-who" }, h("b", null, f.display_name), h("small", null, `@${f.username}`)), h("span", { class: "gp-tick", "aria-hidden": "true" }, icon("check", 16)));
  rows.append(...(list.length ? list.map(row) : [h("p", { class: "gp-none" }, skip.size ? "All your friends are in it already." : "Add some friends first: a group is for you and your friends.")]));
  find.addEventListener("input", () => {
    const q = find.value.trim().toLowerCase().replace(/^@/, "");
    for (const r of rows.querySelectorAll<HTMLElement>(".gp-friend")) r.hidden = !!q && !r.dataset.name!.includes(q);
  });
  say();
  return {
    el: h("div", { class: "gp-picker" }, list.length > 6 && h("label", { class: "gp-find-row" }, icon("search", 16), find), count, rows),
    chosen: () => [...chosen],
  };
}

/** Make a group: a name, a picture, and friends to invite. */
export function openNewGroup(preselect: string[] = []): void {
  if (groups.state.status === "missing") {
    toast("Group chats aren't set up on this site yet", "bad");
    return;
  }
  const d = new Dialog("New group", "group-dialog");
  let picNow = startPic();
  const preview = h("button", { type: "button", class: "gd-pic", title: "Choose a picture", "aria-label": "Choose the group's picture", "data-sfx": "" }, groupPic({ pic: picNow, image: null }, 88), h("span", { class: "gd-pic-edit" }, icon("image", 16)));
  preview.addEventListener("click", () => openPicturePicker(picNow, null, async n => {
    picNow = n;
    preview.firstElementChild!.replaceWith(groupPic({ pic: n, image: null }, 88));
    once(preview, "pop-in");
  }));
  const name = h("input", { class: "field gd-name", type: "text", placeholder: "Name the group", "aria-label": "Group name", maxlength: String(GROUP_NAME_MAX), autocomplete: "off" });
  const create = h("button", { class: "btn btn-accent", type: "submit", disabled: true }, icon("users", 18), "Create group");
  let picked: string[] = [];
  const check = () => { create.disabled = !name.value.trim(); };
  const picker = friendPicker(new Set(), GROUP_MAX - 1, ids => { picked = ids; check(); });
  for (const id of preselect) picker.el.querySelector<HTMLElement>(`.gp-friend[data-id="${id}"]`)?.click();
  name.addEventListener("input", check);
  const form = h("form", { class: "gd-form" },
    h("div", { class: "gd-top" }, preview, h("label", { class: "gd-name-row" }, h("span", null, "Group name"), name, h("small", null, "You can change the name and picture later."))),
    h("h3", { class: "gd-sub" }, "Invite friends"),
    picker.el,
    h("p", { class: "gd-note" }, icon("info", 16), "They join when they accept. You're the group's owner: you can add people and choose admins to help."),
    h("div", { class: "dialog-actions" }, h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Cancel"), create));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!name.value.trim()) return;
    let id = "";
    if (await act(create, async () => { id = await groups.create(name.value, picked, picNow); })) {
      d.close();
      sfx("yay");
      toast(picked.length ? `${name.value.trim()} is ready. Invited ${picked.length} ${picked.length === 1 ? "friend" : "friends"}` : `${name.value.trim()} is ready`, "good");
      navigate(`social/g/${id}`);
    }
  });
  d.set(h("h2", null, icon("users", 26), "New group"), form);
  d.open();
  requestAnimationFrame(() => name.focus());
}

/**
 * Choose a picture: one from the avatar library, or (`upload`, for a group that exists) one from
 * your device.
 */
function openPicturePicker(current: number, upload: ((file: File) => Promise<void>) | null, pick: (n: number) => Promise<void>): void {
  const d = new Dialog("Choose a picture", "group-dialog gpp");
  const grid = h("div", { class: "gpp-grid", role: "radiogroup", "aria-label": "Pictures" });
  const tabs = AVATAR_GROUPS.map((g, i) => h("button", { type: "button", "aria-pressed": "false", "data-sfx": "tab", onclick: () => show(i) }, g.name));
  const show = (i: number) => {
    tabs.forEach((t, k) => t.setAttribute("aria-pressed", String(k === i)));
    grid.replaceChildren(...AVATAR_GROUPS[i]!.packs.flatMap(p => p.avatars).map(a => {
      const img = avatarImg(a.id, 64);
      img.loading = "lazy";
      return h("button", {
        type: "button", class: "gpp-pic", role: "radio", "aria-checked": String(a.id === current), "aria-label": a.name, title: a.name, "data-sfx": "pick",
        onclick: async (e: Event) => {
          if (await act(e.currentTarget as HTMLButtonElement, () => pick(a.id))) d.close();
        },
      }, img);
    }));
    grid.scrollTop = 0;
  };
  const start = Math.max(0, AVATAR_GROUPS.findIndex(g => g.packs.some(p => p.avatars.some(a => a.id === current))));
  const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", class: "visually-hidden", "aria-label": "Upload a picture" });
  const uploadBtn = upload && h("button", { class: "btn btn-sm", type: "button", onclick: () => file.click() }, icon("download", 16), "Upload a picture");
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f || !upload) return;
    if (f.size > 12 * 1024 * 1024) return void toast("That picture is too big (12 MB at most)", "bad");
    if (await act(uploadBtn, () => upload(f), "Picture changed")) d.close();
  });
  d.set(
    h("h2", null, icon("image", 26), "Choose a picture"),
    h("div", { class: "gpp-bar" }, h("div", { class: "segmented gpp-tabs", "aria-label": "Picture groups" }, ...tabs), uploadBtn, upload && file),
    grid);
  show(start);
  d.open();
}

/** Ask, then leave a group (or decline its invite). */
export function confirmLeave(g: Group, after?: () => void): void {
  const owner = g.role === "owner";
  const d = new Dialog(`Leave ${g.name}?`, "confirm");
  d.set(
    h("h2", null, `Leave ${g.name}?`),
    h("p", null, owner
      ? "You made this group. If you leave, the longest-serving admin (or else the longest member) takes it over. If you're the last one in it, it goes."
      : "You won't see new messages, and someone will have to invite you again to come back."),
    h("div", { class: "dialog-actions" },
      h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => d.close() }, "Stay"),
      h("button", {
        class: "btn btn-danger", type: "button",
        onclick: async (e: Event) => {
          if (!(await act(e.currentTarget as HTMLButtonElement, () => groups.leave(g.id), `You left ${g.name}`))) return;
          d.close();
          after?.();
          navigate("social");
        },
      }, icon("logout", 18), "Leave group")),
  );
  d.open();
}

const ROLE_NAME = { owner: "Owner", admin: "Admin", member: "" } as const;

/** A group's info: its name and picture, who's in it, and (for admins) changing them. */
export function openGroupInfo(id: string): void {
  const d = new Dialog("Group info", "group-dialog gi");
  const me = meNow();
  let g = groups.group(id);
  if (!g) return;
  let members: GroupMember[] = [];
  let editingName = false;
  const draw = () => {
    g = groups.group(id) ?? g;
    if (!g) return d.close();
    const grp = g;
    const admin = isAdmin(grp.role);
    const joined = members.filter(m => m.joined);
    const invited = members.filter(m => !m.joined);
    const nameEl: Child = editingName && admin ? renameForm(grp) : h("h2", { class: "gi-name" }, grp.name,
      admin && h("button", { class: "icon-btn gi-rename", type: "button", title: "Rename the group", "aria-label": "Rename the group", "data-sfx": "", onclick: () => { editingName = true; draw(); d.body.querySelector<HTMLInputElement>(".gi-name-in")?.focus(); } }, icon("edit", 18)));
    const picBox = admin
      ? h("button", { type: "button", class: "gd-pic gi-pic", title: "Change the picture", "aria-label": "Change the group's picture", "data-sfx": "", onclick: () => changePicture(grp) }, groupPic(grp, 112), h("span", { class: "gd-pic-edit" }, icon("image", 16)))
      : h("span", { class: "gd-pic gi-pic" }, groupPic(grp, 112));
    const muted = isMuted(`g:${grp.id}`);
    const roomLeft = GROUP_MAX - members.length;
    d.set(
      h("div", { class: "gi-top" }, picBox,
        h("div", { class: "gi-title" }, nameEl,
          h("p", { class: "gi-meta" }, `${joined.length} ${joined.length === 1 ? "member" : "members"}${invited.length ? ` · ${invited.length} invited` : ""} · made ${timeAgo(Date.parse(grp.createdAt))}`),
          h("p", { class: "gi-you" }, grp.role === "owner" ? "You're the owner" : grp.role === "admin" ? "You're an admin" : "Admins can add people and change the group"))),
      h("div", { class: "gi-acts", "data-pad-row": "" },
        admin && h("button", { class: "btn btn-sm btn-accent", type: "button", disabled: roomLeft <= 0, title: roomLeft <= 0 ? "The group is full" : undefined, onclick: () => addPeople(grp) }, icon("userPlus", 16), "Add people"),
        h("button", {
          class: "btn btn-sm", type: "button", "aria-pressed": String(muted),
          onclick: () => { setMuted(`g:${grp.id}`, !muted); toast(muted ? `You'll hear from ${grp.name} again` : `Muted: ${grp.name} won't pop up or make a sound`); draw(); },
        }, icon(muted ? "bell" : "bellOff", 16), muted ? "Unmute" : "Mute"),
        h("button", { class: "btn btn-sm btn-danger gi-leave", type: "button", onclick: () => confirmLeave(grp, () => d.close()) }, icon("logout", 16), "Leave")),
      h("h3", { class: "gd-sub" }, "In the group", h("span", { class: "fl-count" }, `${joined.length} of ${GROUP_MAX}`)),
      h("div", { class: "gi-members", role: "list" }, members.length ? joined.map(m => memberRow(grp, m)) : h("p", { class: "gp-none" }, "Loading…")),
      invited.length > 0 && h("h3", { class: "gd-sub" }, "Invited", h("span", { class: "fl-count" }, "waiting for an answer")),
      invited.length > 0 && h("div", { class: "gi-members", role: "list" }, invited.map(m => memberRow(grp, m))));
  };
  const memberRow = (grp: Group, m: GroupMember): HTMLElement => {
    const mine = m.id === me;
    const canAct = isAdmin(grp.role) && !mine && m.role !== "owner";
    const by = m.invitedBy ? members.find(x => x.id === m.invitedBy) : undefined;
    const busy = (e: Event) => e.currentTarget as HTMLButtonElement;
    return h("div", { class: `gi-member${m.joined ? "" : " invited"}`, role: "listitem", "data-pad-row": "" },
      pic(m.pic, 40),
      h("a", { class: "gi-who", href: profileLink(m.username), "data-sfx": "nav", onclick: () => d.close() },
        h("b", null, mine ? `${m.display_name} (you)` : m.display_name),
        h("small", null, m.joined ? `@${m.username}` : `Invited${by ? ` by ${by.id === me ? "you" : by.display_name}` : ""}`)),
      ROLE_NAME[m.role] && m.joined && h("span", { class: `gi-role role-${m.role}` }, icon(m.role === "owner" ? "star" : "shield", 13), ROLE_NAME[m.role]),
      canAct && h("span", { class: "gi-member-acts" },
        m.joined && h("button", {
          class: "btn btn-sm btn-ghost", type: "button", title: m.role === "admin" ? "Remove as admin" : "Make admin",
          "aria-label": m.role === "admin" ? `Remove ${m.display_name} as an admin` : `Make ${m.display_name} an admin`,
          onclick: (e: Event) => void act(busy(e), () => groups.setAdmin(grp.id, m.id, m.role !== "admin"), m.role === "admin" ? `${m.display_name} isn't an admin now` : `${m.display_name} is an admin now`).then(ok => ok && reload()),
        }, icon("shield", 16), h("span", { class: "hide-narrow" }, m.role === "admin" ? "Remove admin" : "Make admin")),
        h("button", {
          class: "btn btn-sm btn-ghost gi-remove", type: "button", title: m.joined ? "Remove from the group" : "Take back the invite",
          "aria-label": m.joined ? `Remove ${m.display_name} from the group` : `Take back ${m.display_name}'s invite`,
          onclick: (e: Event) => void act(busy(e), () => groups.remove(grp.id, m.id), m.joined ? `${m.display_name} is out of the group` : "Invite taken back").then(ok => ok && reload()),
        }, icon("x", 16))),
      mine && m.role === "admin" && h("button", {
        class: "btn btn-sm btn-ghost", type: "button", title: "Stop being an admin",
        onclick: (e: Event) => void act(busy(e), () => groups.setAdmin(grp.id, m.id, false), "You're not an admin now").then(ok => ok && reload()),
      }, h("span", null, "Step down")));
  };
  const renameForm = (grp: Group): HTMLElement => {
    const input = h("input", { class: "field gi-name-in", type: "text", value: grp.name, maxlength: String(GROUP_NAME_MAX), "aria-label": "Group name", autocomplete: "off" });
    const save = h("button", { class: "btn btn-sm btn-accent", type: "submit" }, icon("check", 16), "Save");
    const form = h("form", { class: "gi-rename-form" }, input, save,
      h("button", { class: "btn btn-sm", type: "button", "data-sfx": "back", onclick: () => { editingName = false; draw(); } }, "Cancel"));
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (input.value.trim() === grp.name) { editingName = false; draw(); return; }
      if (await act(save, () => groups.rename(grp.id, input.value), "Group renamed")) { editingName = false; draw(); }
    });
    input.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); editingName = false; draw(); } });
    return form;
  };
  const changePicture = (grp: Group) => openPicturePicker(grp.pic, file => groups.uploadPic(grp.id, file), async n => {
    await groups.setPic(grp.id, n);
    toast("Picture changed", "good");
  });
  const addPeople = (grp: Group) => {
    const a = new Dialog("Add people", "group-dialog");
    const add = h("button", { class: "btn btn-accent", type: "button", disabled: true }, icon("userPlus", 18), "Invite");
    let picked: string[] = [];
    const picker = friendPicker(new Set(members.map(m => m.id)), GROUP_MAX - members.length, ids => { picked = ids; add.disabled = !ids.length; });
    add.addEventListener("click", async () => {
      let n = 0;
      if (await act(add, async () => { n = await groups.invite(grp.id, picked); })) {
        a.close();
        toast(n ? `Invited ${n} ${n === 1 ? "friend" : "friends"} to ${grp.name}` : "They're in it already", "good");
        reload();
      }
    });
    a.set(h("h2", null, icon("userPlus", 26), `Add people to ${grp.name}`), picker.el,
      h("div", { class: "dialog-actions" }, h("button", { class: "btn", type: "button", "data-sfx": "back", onclick: () => a.close() }, "Cancel"), add));
    a.open();
  };
  let asked = 0;
  const reload = () => {
    const n = ++asked;
    void groups.members(id).then(list => {
      if (n !== asked || !d.el.isConnected) return;
      members = list;
      draw();
    }, e => toast((e as Error).message, "bad"));
  };
  // (a change made by someone else while it's open: drawn again)
  const stopGroups = groups.subscribe(s => {
    if (!d.el.isConnected) return;
    if (!s.groups.some(x => x.id === id)) return d.close();
    if (!editingName) draw();
  });
  const stopMsgs = groups.onMessage(m => { if (m.recipient === id && m.kind === "event") reload(); });
  draw();
  reload();
  d.open(() => { stopGroups(); stopMsgs(); });
}

/** An invite to a group, beside the list: who asked, who's in it, and Join or Decline. */
export function inviteCard(g: Group): HTMLElement {
  const by = social.state.friends.find(f => f.id === g.invitedBy);
  const faces = h("span", { class: "gic-faces", "aria-hidden": "true" });
  const who = h("p", { class: "gic-who" }, `${g.members} ${g.members === 1 ? "member" : "members"}`);
  void groups.members(g.id).then(list => {
    const joined = list.filter(m => m.joined);
    faces.replaceChildren(...joined.slice(0, 5).map(m => pic(m.pic, 36)));
    who.textContent = listNames(joined.length <= 3 ? joined.map(m => m.display_name) : [...joined.slice(0, 2).map(m => m.display_name), `${joined.length - 2} others`]) + (joined.length === 1 ? " is in it" : " are in it");
  }, () => {});
  return h("div", { class: "card chat-blade chat-empty group-invite" },
    h("div", { class: "chat-pick" },
      h("span", { class: "gic-pic" }, groupPic(g, 112)),
      h("b", null, g.name),
      h("p", null, by ? `${by.display_name} invited you to this group` : "You've been invited to this group"),
      faces, who,
      h("div", { class: "dialog-actions gic-acts" },
        h("button", { class: "btn", type: "button", onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => groups.answer(g.id, false), "Invite declined").then(ok => ok && navigate("social")) }, "Decline"),
        h("button", { class: "btn btn-accent", type: "button", onclick: (e: Event) => void act(e.currentTarget as HTMLButtonElement, () => groups.answer(g.id, true)).then(ok => { if (ok) { sfx("yay"); toast(`You joined ${g.name}`, "good"); } }) }, icon("check", 18), "Join group"))));
}

/** What the last thing said in a group was, in a line. */
export function groupLastLine(g: Group): string {
  const m = g.last;
  if (!m) return `${g.members} ${g.members === 1 ? "member" : "members"}`;
  const me = meNow();
  const name = (id: string, start: boolean) => id === me ? (start ? "You" : "you") : social.state.friends.find(f => f.id === id)?.display_name ?? "someone";
  if (m.kind === "event") return groupEvent(m.body, m.sender, (id, start) => { const n = name(id, start); return start ? n[0]!.toUpperCase() + n.slice(1) : n; });
  const who = m.sender === me ? "You" : social.state.friends.find(f => f.id === m.sender)?.display_name;
  return who ? `${who}: ${messageLine(m)}` : messageLine(m);
}

/**
 * The groups at the top of the friends list: invites first (with Join and Decline), then your
 * groups, the newest chat first. Hidden while there are none and the database doesn't have them.
 */
export function groupsList(chosen: string | null): HTMLElement | null {
  const s = groups.state;
  if (s.status !== "ready" || (!s.groups.length && !s.invites.length)) return null;
  const rows: Child[] = [];
  rows.push(h("h3", { class: "fl-head" }, icon("users", 14), "Groups", h("span", { class: "fl-count" }, String(s.groups.length)),
    h("button", { class: "fl-head-btn", type: "button", "data-sfx": "", title: "New group", "aria-label": "New group", onclick: () => openNewGroup() }, icon("plus", 14), "New")));
  for (const g of s.invites) {
    rows.push(h("a", { class: "fl-row fl-group fl-request", href: groupLink(g.id), "data-sfx": "nav", "data-group": g.id, "aria-current": chosen === g.id ? "true" : null },
      groupPic(g, 52),
      h("span", { class: "fl-who" }, h("b", null, g.name), h("small", null, "Invite: tap to see it")),
      h("span", { class: "fl-badge" }, "New")));
  }
  for (const g of s.groups) {
    const muted = isMuted(`g:${g.id}`);
    rows.push(h("a", {
      class: `fl-row fl-group${g.unread ? " unread" : ""}`, href: groupLink(g.id), "data-sfx": "nav", "data-group": g.id,
      "aria-current": chosen === g.id ? "true" : null,
      "aria-label": `${g.name}, group${g.unread ? `, ${g.unread} new message${g.unread === 1 ? "" : "s"}` : ""}`,
    },
    groupPic(g, 52),
    h("span", { class: "fl-who" }, h("b", null, g.name, muted && h("span", { class: "fl-muted", title: "Muted" }, icon("bellOff", 14))), h("small", null, groupLastLine(g))),
    g.unread ? h("span", { class: "fl-badge" }, g.unread > 99 ? "99+" : String(g.unread)) : icon("chevronRight", 18)));
  }
  return h("div", { class: "fl-groups" }, rows);
}
