
import * as React from "react"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import type { CustomFieldRef } from "@/lib/tableImport"

const CustomFieldsContext = React.createContext<CustomFieldRef[]>([])

/** The workspace's own fields for the page's records (keywords or blogs). */
export function CustomFieldsProvider({
  fields,
  children,
}: {
  fields: CustomFieldRef[]
  children: React.ReactNode
}) {
  return <CustomFieldsContext.Provider value={fields}>{children}</CustomFieldsContext.Provider>
}

export function useCustomFields() {
  return React.useContext(CustomFieldsContext)
}

/** Form name for a custom field's input, read back by customValuesFromForm. */
export const customInputName = (id: string) => `custom:${id}`

/** One text input per custom field, for the add and edit forms. */
export function CustomFieldInputs({
  idPrefix,
  values,
}: {
  idPrefix: string
  values?: Record<string, string> | null
}) {
  const fields = useCustomFields()
  if (fields.length === 0) return null
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {fields.map((field) => (
        <div key={field.id}>
          <Label htmlFor={`${idPrefix}-${field.id}`}>{field.label}</Label>
          <Input
            id={`${idPrefix}-${field.id}`}
            name={customInputName(field.id)}
            defaultValue={values?.[field.id] ?? ""}
            maxLength={1000}
            className="mt-1.5"
          />
        </div>
      ))}
    </div>
  )
}
