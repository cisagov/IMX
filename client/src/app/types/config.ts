export interface CustomTaxiiInfo {
  url: string;
  username: string;
  password: string;
  cert: string | null;
  key: string | null;
  roles: string[];
  useCert: boolean;
  pem: string | null;
  certPassword: string;
}

export const emptyCustomTaxiiInfo = (): CustomTaxiiInfo => ({
  url: "",
  username: "",
  password: "",
  cert: null,
  key: null,
  roles: [],
  useCert: false,
  pem: null,
  certPassword: "",
});
