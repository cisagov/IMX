import "@angular/compiler";
import { describe, expect, it } from "vitest";
import type { EnvService } from "../env-service/env.service";
import type { SubmissionsService } from "../submissions-service/submissions.service";
import { UserDataComponent } from "./user-data.component";

describe("My Profile user dropdown", () => {
  it("lists the same users as the Dashboard: the team, then group members and groups", async () => {
    const team = ["alice", "bob"];
    const component = new UserDataComponent(
      { getError: "" } as unknown as SubmissionsService,
      {
        getUsername: () => "alice",
        getUserArr: () => team,
        getGroupInfo: () => ({ analysts: [{ user: "bob" }, { user: "carol" }] }),
        checkAuth: async () => true,
      } as unknown as EnvService,
      document,
    );

    // jsdom starts with a null history.state.
    history.replaceState({}, "");

    await component.ngOnInit();

    const options = (component as unknown as { selectionOptions: string[] }).selectionOptions;
    expect(options).toEqual(["alice", "bob", "carol", "analysts (group)"]);
    expect(team).toEqual(["alice", "bob"]);
  });
});
