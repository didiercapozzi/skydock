const filmNameOf = (baseName: string) => `${baseName}.mp4`

const EDIT_ENDING = '.edit.json'

const editNameOf = (baseName: string) => `${baseName}${EDIT_ENDING}`

const filmTemplateNameOf = (name: string) => `${name}.film-template.json`

export { EDIT_ENDING, editNameOf, filmNameOf, filmTemplateNameOf }
