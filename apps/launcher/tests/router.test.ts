import { describe, expect, it } from "vitest";
import { partsOf, routeToUrl } from "../src/app/router";

describe("plain addresses for the launcher's pages", () => {
  it("writes a route as its address", () => {
    expect(routeToUrl("")).toBe("/");
    expect(routeToUrl("social/maya")).toBe("/social/maya");
    expect(routeToUrl("/settings")).toBe("/settings");
    expect(routeToUrl("games")).toBe("/games");
    expect(routeToUrl("games?sort=most")).toBe("/games?sort=most");
  });

  it("puts a game's page at /game/<id>, clear of the game itself at /games/<id>/", () => {
    expect(routeToUrl("games/kickoff")).toBe("/game/kickoff");
    expect(partsOf("/game/kickoff")).toEqual(["games", "kickoff"]);
  });

  it("reads an address back as the route", () => {
    expect(partsOf("/")).toEqual([]);
    expect(partsOf("/social/maya")).toEqual(["social", "maya"]);
    expect(partsOf("/players/ana%20b")).toEqual(["players", "ana b"]);
    expect(partsOf("/games")).toEqual(["games"]);
  });

  it("turns an old #/ address into its plain one", () => {
    expect(routeToUrl("#/games/gracia")).toBe("/game/gracia");
    expect(routeToUrl("#/settings")).toBe("/settings");
  });
});
