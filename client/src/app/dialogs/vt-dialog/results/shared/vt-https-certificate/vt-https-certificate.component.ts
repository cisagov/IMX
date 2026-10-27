import { ChangeDetectionStrategy, Component, Input } from "@angular/core";
import { CommonModule } from "@angular/common";
import { formatCertificateDN, formatWhoisDate } from "../../../vt-dialog.utils";

/** "Last HTTPS Certificate" section shared by the IP and domain panels. */
@Component({
  selector: "app-vt-https-certificate",
  imports: [CommonModule],
  templateUrl: "./vt-https-certificate.component.html",
  styleUrl: "../../vt-results.css",
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: "d-block" },
})
export class VtHttpsCertificateComponent {
  /** VT `last_https_certificate` attributes object. */
  @Input({ required: true }) cert: any;
  /** VT `last_https_certificate_date` (Unix seconds). */
  @Input() certDate?: number;

  protected readonly formatCertificateDN = formatCertificateDN;
  protected readonly formatWhoisDate = formatWhoisDate;
}
