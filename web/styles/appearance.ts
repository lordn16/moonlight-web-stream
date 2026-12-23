import { Settings } from "../component/settings_menu"

export function applyAppearanceSettings(settings: Pick<Settings, "backgroundImageUrl">) {
    const url = settings.backgroundImageUrl?.trim()

    const applyBodyClass = () => {
        if (!document.body) {
            return
        }
        if (url) {
            document.body.classList.add("has-bg-image")
        } else {
            document.body.classList.remove("has-bg-image")
        }
    }

    if (url) {
        document.documentElement.style.setProperty("--ml-bg-image", `url("${url}")`)
    } else {
        document.documentElement.style.removeProperty("--ml-bg-image")
    }

    if (document.body) {
        applyBodyClass()
    } else {
        document.addEventListener("DOMContentLoaded", applyBodyClass, { once: true })
    }
}
