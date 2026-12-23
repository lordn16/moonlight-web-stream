export type DeviceCustomization = {
    iconUrl?: string
    displayName?: string
    info?: string
    bootApiUrl?: string
    shutdownApiUrl?: string
    statusApiUrl?: string
    f7ApiUrl?: string
    biosApiUrl?: string
}

const STORAGE_KEY = "mlDeviceCustomizations"

function readAll(): Record<string, DeviceCustomization> {
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) {
            return {}
        }
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === "object") {
            return parsed as Record<string, DeviceCustomization>
        }
    } catch (_err) { }
    return {}
}

function writeAll(data: Record<string, DeviceCustomization>) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

export function getDeviceCustomization(hostId: number): DeviceCustomization {
    return readAll()[String(hostId)] ?? {}
}

export function setDeviceCustomization(hostId: number, customization: DeviceCustomization) {
    const all = readAll()
    const hasContent = customization.iconUrl?.trim()
        || customization.displayName?.trim()
        || customization.info?.trim()
        || customization.bootApiUrl?.trim()
        || customization.shutdownApiUrl?.trim()
        || customization.statusApiUrl?.trim()
        || customization.f7ApiUrl?.trim()
        || customization.biosApiUrl?.trim()

    if (hasContent) {
        all[String(hostId)] = {
            iconUrl: customization.iconUrl?.trim() || undefined,
            displayName: customization.displayName?.trim() || undefined,
            info: customization.info?.trim() || undefined,
            bootApiUrl: customization.bootApiUrl?.trim() || undefined,
            shutdownApiUrl: customization.shutdownApiUrl?.trim() || undefined,
            statusApiUrl: customization.statusApiUrl?.trim() || undefined,
            f7ApiUrl: customization.f7ApiUrl?.trim() || undefined,
            biosApiUrl: customization.biosApiUrl?.trim() || undefined,
        }
    } else {
        delete all[String(hostId)]
    }

    writeAll(all)
}

export function mergeServerDeviceCustomizations(serverCustomizations: Record<string, DeviceCustomization> | undefined | null) {
    if (!serverCustomizations || typeof serverCustomizations !== "object") {
        return
    }
    const all = readAll()
    let changed = false
    for (const hostId in serverCustomizations) {
        if (JSON.stringify(all[hostId]) !== JSON.stringify(serverCustomizations[hostId])) {
            all[hostId] = serverCustomizations[hostId]
            changed = true
        }
    }
    if (changed) {
        writeAll(all)
    }
}
