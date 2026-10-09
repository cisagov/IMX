export class ImpactExtensions {
  state_change_type: string = "";
  initial_ref: string = "";
  result_ref: string = "";

  constructor(state_change_type: string, initial_ref?: string, result_ref?: string) {
    this.state_change_type = state_change_type || "";
    this.initial_ref = initial_ref || "";
    this.result_ref = result_ref || "";
  }
}
