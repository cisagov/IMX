import { describe, expect, it } from "vitest";
import { ACS_EXTENSION_ID, ANALYST1_ACS_RULES, AcsEditor } from "./acs-editor";
import { acs_enums } from "../../dialogs/analyst1-dialog/acs-types";

const CYBER_THREAT = "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT";

function editorFor(destination: (typeof acs_enums.destination)[number]): AcsEditor {
  const editor = new AcsEditor();
  editor.config.destination = destination;
  editor.updateDestination();
  return editor;
}

describe("AcsEditor destinations", () => {
  it.each(acs_enums.destination)("%s produces a valid marking that reads back as itself", (d) => {
    const editor = editorFor(d);
    expect(editor.isValid).toBe(true);

    editor.determineDestination(false);
    expect(editor.config.destination).toBe(d);
  });

  it("restricts a Federal-only marking to denied anonymous access", () => {
    const { config } = editorFor("Federal");
    expect(config.usage_permissions).toBe("Deny");
    expect(config.further_sharing).toBe("Deny");
    expect(config.access_privilege_list).toEqual([
      {
        privilege_action: "ANONYMOUSACCESS",
        rule_effect: "deny",
        privilege_scope: {
          entity: ["ALL"],
          permitted_nationalities: ["ALL"],
          permitted_organizations: ["ALL"],
        },
      },
    ]);
  });

  it("makes a public TLP:CLEAR marking publicly releasable and drops that when narrowed", () => {
    const editor = editorFor("Federal, Public (TLP:CLEAR)");
    expect(editor.selectedFormalDeterminations).toEqual([CYBER_THREAT, "PUBREL"]);
    expect(editor.config.access_privilege_list[0]?.rule_effect).toBe("permit");

    editor.config.destination = "Federal, CISCP (TLP:AMBER)";
    editor.updateDestination();
    expect(editor.selectedFormalDeterminations).toEqual([CYBER_THREAT]);
    expect(editor.config.control_shareability).toEqual(["CISCP"]);
    expect(editor.config.further_sharing_list).toEqual([
      { sharing_scope: ["NONFED"], rule_effect: "permit" },
    ]);
    expect(editor.config.access_privilege_list[0]?.rule_effect).toBe("deny");
  });
});

describe("AcsEditor validation", () => {
  it("requires a destination", () => {
    const editor = new AcsEditor();
    editor.validate();
    expect(editor.isValid).toBe(false);
    expect(editor.errors.destination).toBe("Destination must be filled");
  });

  it("rejects PUBREL on destinations that are not publicly releasable", () => {
    const editor = editorFor("Federal, Public (TLP:GREEN)");
    editor.formalDeterminationText = "PUBREL";
    editor.addFormalDetermination();
    expect(editor.isValid).toBe(false);
    expect(editor.errors.formal_determination).toBe("Must not include PUBREL");

    editor.removeFormalDetermination(editor.selectedFormalDeterminations.indexOf("PUBREL"));
    expect(editor.isValid).toBe(true);
  });

  it("rejects an unrestricted PUBREL-only marking that stays Federal", () => {
    const editor = editorFor("Federal");
    editor.selectedFormalDeterminations = ["PUBREL"];
    editor.config.usage_permissions = "Permit";
    editor.config.further_sharing = "Permit";
    editor.validate();
    expect(editor.isValid).toBe(false);
    expect(editor.errors.formal_determination).toContain("PUBREL/PERMIT/PERMIT is not allowed");
  });

  it("offers only the formal determinations not selected yet", () => {
    const editor = new AcsEditor();
    editor.formalDeterminationText = "a";
    editor.filterFormalDetermination();
    expect(editor.filteredFormalDeterminationOptions).toEqual(["AIS"]);
  });
});

describe("AcsEditor access privileges and further sharing", () => {
  it("only lets known values that fit the list be added", () => {
    const editor = new AcsEditor();
    const canAdd = (value: string) => {
      editor.config.entity = value as never;
      editor.validateAddString("entity");
      return editor.enableAddValue.entity_list;
    };

    expect(canAdd("")).toBe(false);
    expect(canAdd("NOT-AN-ENTITY")).toBe(false);
    expect(canAdd("GOV")).toBe(true);

    editor.addString("entity");
    expect(editor.config.entity_list).toEqual(["GOV"]);
    expect(canAdd("GOV")).toBe(false);
    expect(canAdd("ALL")).toBe(false);
    expect(editor.filterOptions("entity")).not.toContain("GOV");

    editor.removeString("entity", "GOV");
    expect(canAdd("ALL")).toBe(true);
    editor.addString("entity");
    expect(canAdd("MIL")).toBe(false);
  });

  it("adds and removes rules, keeping their collapsed state in step", () => {
    const editor = editorFor("Federal");
    const { config } = editor;

    config.privilege_action = "DSPLY";
    config.usage_rule_effect = "Permit";
    editor.validateAddObj();
    expect(editor.enableObj.access_privilege).toBe(false);

    config.entity = "GOV";
    editor.addString("entity");
    expect(editor.enableObj.access_privilege).toBe(true);

    editor.addObj("access_privilege_list");
    expect(config.access_privilege_list[1]).toEqual({
      privilege_action: "DSPLY",
      rule_effect: "permit",
      privilege_scope: { entity: ["GOV"] },
    });
    expect(config.entity_list).toEqual([]);
    expect(editor.enableObj.access_privilege).toBe(false);
    expect(editor.access_privilege_collapse).toEqual([false]);

    config.sharing_scope = "SECTOR";
    editor.addString("sharing_scope");
    config.further_rule_effect = "Deny";
    editor.validateAddObj();
    expect(editor.enableObj.further_sharing).toBe(true);
    editor.addObj("further_sharing_list");
    expect(config.further_sharing_list.at(-1)).toEqual({
      sharing_scope: ["SECTOR"],
      rule_effect: "deny",
    });

    editor.collapseJson("further_sharing_collapse", 0);
    expect(editor.further_sharing_collapse).toEqual([true]);
    editor.removeObj("further_sharing", 0);
    expect(editor.further_sharing_collapse).toEqual([]);
  });
});

describe("AcsEditor markings", () => {
  it("builds the marking definition the form describes", () => {
    const editor = editorFor("Federal, Public, CISCP (TLP:AMBER)");
    const marking = editor.buildMarking("identity--author");

    expect(marking).toMatchObject({
      type: "marking-definition",
      spec_version: "2.1",
      created_by_ref: "identity--author",
    });
    expect(marking.id).toMatch(/^marking-definition--[0-9a-f-]{36}$/);
    expect(marking.extensions[ACS_EXTENSION_ID]).toEqual({
      extension_type: "property-extension",
      identifier: "isa:guide.19001.DFTA-a9bdb603-7f4f-44c6-acb0-d47f614e64b2",
      create_date_time: marking.created,
      responsible_entity_custodian: "USA.DHS.CISA.CSD.TH",
      responsible_entity_originator: "USA.DHS.CISA.CSD.TH",
      policy_reference: "urn:isa:policy:acs:ns:v3.0?privdefault=deny&sharedefault=deny",
      control_set: {
        classification: "U",
        formal_determination: [CYBER_THREAT],
        shareability: ["AIS", "CISCP"],
      },
      authority_reference: ["urn:isa:authority:ais"],
      access_privilege: editor.config.access_privilege_list,
      further_sharing: [{ sharing_scope: ["NONFED"], rule_effect: "permit" }],
    });
  });

  it("leaves out empty lists and carries over extra control-set properties", () => {
    const editor = editorFor("Federal, Public (TLP:CLEAR)");
    editor.config.access_privilege_list = [];
    const details = editor.buildMarking("identity--author", {
      permitted_nationalities: ["USA"],
    }).extensions[ACS_EXTENSION_ID];

    expect(details?.control_set).toEqual({
      classification: "U",
      permitted_nationalities: ["USA"],
      formal_determination: [CYBER_THREAT, "PUBREL"],
    });
    expect(details).not.toHaveProperty("access_privilege");
    expect(details).not.toHaveProperty("further_sharing");
  });

  it("does not let later edits to the form change a marking already built", () => {
    const editor = editorFor("Federal, Public (TLP:CLEAR)");
    const details = editor.buildMarking("identity--author").extensions[ACS_EXTENSION_ID];

    editor.config.destination = "Federal";
    editor.updateDestination();

    expect(details?.access_privilege?.[0]?.rule_effect).toBe("permit");
  });

  it("loads an existing marking and reads it back as the same destination", () => {
    const source = editorFor("Federal, CISCP (TLP:GREEN)");
    const editor = new AcsEditor();
    editor.load(source.buildMarking("identity--author").extensions[ACS_EXTENSION_ID]);
    editor.determineDestination(false);

    expect(editor.config.destination).toBe("Federal, CISCP (TLP:GREEN)");
    expect(editor.config.usage_permissions).toBe("Deny");
    expect(editor.config.further_sharing).toBe("Permit");
    expect(editor.config.access_privilege_list).toEqual(source.config.access_privilege_list);
    expect(editor.isValid).toBe(true);
  });

  it("keeps the defaults when there is nothing usable to load, and after a reset", () => {
    const fresh = new AcsEditor();
    const editor = editorFor("Federal, Public (TLP:CLEAR)");
    editor.load({ policy_reference: 7 });
    expect(editor.config).toEqual(fresh.config);
    expect(editor.selectedFormalDeterminations).toEqual([CYBER_THREAT]);

    const used = editorFor("Federal, Public (TLP:CLEAR)");
    used.reset();
    expect(used).toEqual(fresh);
  });
});

describe("AcsEditor under Analyst1's rules", () => {
  function analyst1Editor(destination?: (typeof acs_enums.destination)[number]): AcsEditor {
    const editor = new AcsEditor(ANALYST1_ACS_RULES);
    if (destination) {
      editor.config.destination = destination;
      editor.updateDestination();
    }
    return editor;
  }

  it.each(acs_enums.destination)("%s still reads back as itself", (d) => {
    const editor = analyst1Editor(d);
    expect(editor.isValid).toBe(true);

    editor.determineDestination(false);
    expect(editor.config.destination).toBe(d);
  });

  it("leaves the access privilege's effect alone when the destination is Federal", () => {
    // A new marking permits, and Federal keeps that
    const untouched = analyst1Editor("Federal");
    expect(untouched.config.access_privilege_list).toEqual([
      {
        privilege_action: "ANONYMOUSACCESS",
        rule_effect: "permit",
        privilege_scope: {
          entity: ["ALL"],
          permitted_nationalities: ["ALL"],
          permitted_organizations: ["ALL"],
        },
      },
    ]);
    expect(untouched.config.usage_permissions).toBe("Deny");
    expect(untouched.config.further_sharing).toBe("Deny");

    // Whatever an earlier destination set also stays
    const narrowed = analyst1Editor("Federal, Public (TLP:GREEN)");
    expect(narrowed.config.access_privilege_list[0]?.rule_effect).toBe("deny");
    narrowed.config.destination = "Federal";
    narrowed.updateDestination();
    expect(narrowed.config.access_privilege_list[0]?.rule_effect).toBe("deny");
  });

  it("still sets the effect for the destinations beyond Federal", () => {
    expect(
      analyst1Editor("Federal, Public (TLP:CLEAR)").config.access_privilege_list[0]?.rule_effect,
    ).toBe("permit");
    expect(
      analyst1Editor("Federal, CISCP (TLP:AMBER)").config.access_privilege_list[0]?.rule_effect,
    ).toBe("deny");
  });

  it("writes CISCP before AIS when sharing with both", () => {
    expect(
      analyst1Editor("Federal, Public, CISCP (TLP:GREEN)").config.control_shareability,
    ).toEqual(["CISCP", "AIS"]);
    expect(
      analyst1Editor("Federal, Public, CISCP (TLP:AMBER)").config.control_shareability,
    ).toEqual(["CISCP", "AIS"]);
    expect(analyst1Editor("Federal, Public (TLP:GREEN)").config.control_shareability).toEqual([
      "AIS",
    ]);
  });

  it("does not check PUBREL against the destination", () => {
    const green = analyst1Editor("Federal, Public (TLP:GREEN)");
    green.formalDeterminationText = "PUBREL";
    green.addFormalDetermination();
    expect(green.isValid).toBe(true);
    expect(green.errors.formal_determination).toBe("");

    const federal = analyst1Editor("Federal");
    federal.selectedFormalDeterminations = ["PUBREL"];
    federal.config.usage_permissions = "Permit";
    federal.config.further_sharing = "Permit";
    federal.validate();
    expect(federal.isValid).toBe(true);

    // The required fields are still required
    federal.selectedFormalDeterminations = [];
    federal.validate();
    expect(federal.errors.formal_determination).toBe("Formal Determination must be selected");
  });

  it("keeps the formal determinations and expanded rules through a reset", () => {
    const editor = analyst1Editor("Federal, Public (TLP:CLEAR)");
    editor.formalDeterminationText = "OF";
    editor.collapseJson("access_privilege_collapse", 0);

    editor.reset();

    expect(editor.selectedFormalDeterminations).toEqual([CYBER_THREAT, "PUBREL"]);
    expect(editor.formalDeterminationText).toBe("OF");
    expect(editor.access_privilege_collapse).toEqual([true]);
    // The rest of the form does start over
    expect(editor.config).toEqual(new AcsEditor().config);
    expect(editor.isValid).toBe(false);
    expect(editor.errors.destination).toBe("Destination must be filled");
  });
});
