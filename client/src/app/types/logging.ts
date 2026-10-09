export interface AuditEvent {
  [key: string]: unknown;
  action?: string;
  new_page?: string;
  old_page?: string;
}

export interface AuditLog {
  user: string;
  event: AuditEvent;
  resp: Record<string, unknown>;
  log_level: "" | "SUCCESS" | "ERROR" | "UNKNOWN";
}

export function buildAuditLog(
  event: AuditEvent,
  response: Record<string, unknown>,
  username: string,
): AuditLog {
  const log: AuditLog = { user: username, event, resp: {}, log_level: "" };
  for (const [field, value] of Object.entries(response)) {
    if (field === "status") {
      if (value === "pending" || value === "completed" || value === 200) log.log_level = "SUCCESS";
      else if (typeof value === "number" && [0, 400, 401, 403, 404].includes(value))
        log.log_level = "ERROR";
      else log.log_level = "UNKNOWN";
      log.resp[Number.isNaN(Number(value)) ? field : `http_${field}`] = value;
    } else if (event.action !== "query") {
      log.resp[field] = value;
    }
  }
  return log;
}

export interface HttpAuditLog {
  reqUrl: string;
  reqBody?: string;
  reqMethod: string;
  reqHeaders: string;
  origin: string;
  authType: string;
  user?: string;
  resStatus?: number;
  resTime?: string;
  resBody?: string;
  resMessage?: string;
}
