export type AuthFormState = {
  status: "idle" | "error" | "success";
  message?: string;
  fields?: Record<string, string[]>;
};

export const initialAuthFormState: AuthFormState = { status: "idle" };
