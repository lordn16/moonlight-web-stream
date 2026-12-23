import { DetailedHost, DetailedRole, DetailedUser, UndetailedHost } from "../../api_bindings"
import { Api, apiDeleteHost, apiGetHost, isDetailedHost, apiPostPair, apiWakeUp, apiGetUser, apiPatchHost, apiPatchRole } from "../../api"
import { Component, ComponentEvent } from "../index"
import { getCurrentLanguage, getTranslations } from "../../i18n"
import { setContextMenu } from "../context_menu"
import { showNotification } from "../notification"
import { showMessage, showModal } from "../modal/index"
import { HOST_IMAGE, HOST_OVERLAY_LOCK, HOST_OVERLAY_NONE } from "../../resources/index"
import { getDeviceCustomization, setDeviceCustomization } from "./device_customization"
import { EditDeviceModal } from "./edit_modal"
import { getLocalStreamSettings, globalDefaultSettings } from "../settings_menu"

export type HostEventListener = (event: ComponentEvent<Host>) => void

export class Host implements Component {
    private api: Api

    private hostId: number
    private role: DetailedRole | null
    private userCache: DetailedUser | null = null
    private cache: UndetailedHost | DetailedHost | null = null

    private statusInterval: ReturnType<typeof setInterval> | ReturnType<typeof setTimeout> | null = null
    private uptimeInterval: ReturnType<typeof setInterval> | null = null
    private lastF7State: boolean | null = null
    private lastBiosState: boolean | null = null
    private isCustomOnline: boolean | "booting" | undefined = undefined

    private divElement: HTMLDivElement = document.createElement("div")

    private imageElement: HTMLImageElement = document.createElement("img")
    private imageOverlayElement: HTMLImageElement = document.createElement("img")
    private nameElement: HTMLElement = document.createElement("p")
    private infoElement: HTMLElement = document.createElement("p")

    private statusContainer: HTMLDivElement = document.createElement("div")
    private statusIndicatorIcon: HTMLSpanElement = document.createElement("span")
    private statusUptimeClock: HTMLSpanElement = document.createElement("span")

    private f7Container: HTMLDivElement = document.createElement("div")
    private f7Label: HTMLSpanElement = document.createElement("span")
    private f7SwitchLabel: HTMLLabelElement = document.createElement("label")
    private f7Toggle: HTMLInputElement = document.createElement("input")
    private f7Slider: HTMLSpanElement = document.createElement("span")

    private biosContainer: HTMLDivElement = document.createElement("div")
    private biosLabel: HTMLSpanElement = document.createElement("span")
    private biosSwitchLabel: HTMLLabelElement = document.createElement("label")
    private biosToggle: HTMLInputElement = document.createElement("input")
    private biosSlider: HTMLSpanElement = document.createElement("span")

    private btnContainer: HTMLDivElement = document.createElement("div")
    private btnPower: HTMLButtonElement = document.createElement("button")
    private btnForcePower: HTMLButtonElement = document.createElement("button")

    constructor(api: Api, hostId: number, host: UndetailedHost | DetailedHost | null, role: DetailedRole | null = null) {
        this.api = api

        this.hostId = hostId
        this.cache = host
        this.role = role

        // Configure image
        this.imageElement.classList.add("host-image")
        this.imageElement.src = HOST_IMAGE

        // Configure image overlay
        this.imageOverlayElement.classList.add("host-image-overlay")

        // Configure name
        this.nameElement.classList.add("host-name")

        // Configure info
        this.infoElement.classList.add("host-info-text")

        // Custom status container
        this.statusContainer.classList.add("host-status-custom-container")
        this.statusContainer.style.display = "none"

        this.statusIndicatorIcon.classList.add("host-status-custom-icon")
        this.statusUptimeClock.classList.add("host-status-custom-clock")

        this.statusContainer.appendChild(this.statusIndicatorIcon)
        this.statusContainer.appendChild(this.statusUptimeClock)

        // F7 toggle container
        this.f7Container.classList.add("host-f7-container")
        this.f7Container.style.display = "none"
        this.f7Container.addEventListener("click", (e) => e.stopPropagation())

        this.f7Label.innerText = "F7 Script"
        this.f7Label.classList.add("host-f7-label")

        this.f7SwitchLabel.classList.add("switch")
        this.f7Toggle.type = "checkbox"
        this.f7Slider.classList.add("slider", "round")

        this.f7SwitchLabel.appendChild(this.f7Toggle)
        this.f7SwitchLabel.appendChild(this.f7Slider)

        this.f7Container.appendChild(this.f7Label)
        this.f7Container.appendChild(this.f7SwitchLabel)

        this.f7Toggle.addEventListener("change", () => {
            const customization = getDeviceCustomization(this.hostId)
            if (!customization.f7ApiUrl) return
            const enabled = this.f7Toggle.checked
            if (this.lastF7State === enabled) return
            this.lastF7State = enabled
            const url = customization.f7ApiUrl
                .replace(/{enabled}/g, String(enabled))
                .replace(/{state}/g, enabled ? "on" : "off")
            this.runSecretApi(url)
        })

        // BIOS toggle container
        this.biosContainer.classList.add("host-f7-container")
        this.biosContainer.style.display = "none"
        this.biosContainer.addEventListener("click", (e) => e.stopPropagation())

        this.biosLabel.innerText = "Open BIOS on next Boot"
        this.biosLabel.classList.add("host-f7-label")

        this.biosSwitchLabel.classList.add("switch")
        this.biosToggle.type = "checkbox"
        this.biosSlider.classList.add("slider", "round")

        this.biosSwitchLabel.appendChild(this.biosToggle)
        this.biosSwitchLabel.appendChild(this.biosSlider)

        this.biosContainer.appendChild(this.biosLabel)
        this.biosContainer.appendChild(this.biosSwitchLabel)

        this.biosToggle.addEventListener("change", () => {
            const customization = getDeviceCustomization(this.hostId)
            if (!customization.biosApiUrl) return
            const enabled = this.biosToggle.checked
            if (this.lastBiosState === enabled) return
            this.lastBiosState = enabled
            const url = customization.biosApiUrl
                .replace(/{enabled}/g, String(enabled))
                .replace(/{state}/g, enabled ? "on" : "off")
            this.runSecretApi(url)
        })

        // Configure buttons container
        this.btnContainer.classList.add("host-actions-container")

        this.btnPower.classList.add("host-action-btn")
        this.btnPower.addEventListener("click", (e) => {
            e.stopPropagation()
            const customization = getDeviceCustomization(this.hostId)
            const settings = getLocalStreamSettings(this.role ? this.role.default_settings : globalDefaultSettings())
            const url = customization.bootApiUrl || settings.deviceStartApiUrl

            const isOnline = this.isCustomOnline !== undefined ? this.isCustomOnline : (this.cache != null && this.cache.server_state != null)
            if (isOnline === true) {
                this.startFastPolling("shutdown")
            } else {
                this.startFastPolling("booting")
            }

            this.runSecretApi(url)
        })

        this.btnForcePower.classList.add("host-action-btn", "shutdown-btn")
        this.btnForcePower.addEventListener("click", (e) => {
            e.stopPropagation()
            const customization = getDeviceCustomization(this.hostId)
            const settings = getLocalStreamSettings(this.role ? this.role.default_settings : globalDefaultSettings())
            const url = customization.shutdownApiUrl || settings.deviceForceShutdownApiUrl

            this.startFastPolling("shutdown")

            this.runSecretApi(url)
        })

        this.btnContainer.appendChild(this.btnPower)
        this.btnContainer.appendChild(this.btnForcePower)

        // Append elements
        this.divElement.appendChild(this.imageElement)
        this.divElement.appendChild(this.imageOverlayElement)
        this.divElement.appendChild(this.nameElement)
        this.divElement.appendChild(this.infoElement)
        this.divElement.appendChild(this.statusContainer)
        this.divElement.appendChild(this.f7Container)
        this.divElement.appendChild(this.biosContainer)
        this.divElement.appendChild(this.btnContainer)

        this.divElement.addEventListener("click", this.onClick.bind(this))
        this.divElement.addEventListener("contextmenu", this.onContextMenu.bind(this))

        // Update cache
        if (host != null) {
            this.updateCache(host, null)

            apiGetUser(api).then((user) => this.userCache = user)
        } else {
            this.forceFetch()
        }
    }

    setRole(role: DetailedRole | null) {
        this.role = role
    }

    async forceFetch() {
        const [newCache, user] = await Promise.all([
            apiGetHost(this.api, {
                host_id: this.hostId,
            }),
            apiGetUser(this.api)
        ])

        this.updateCache(newCache, user)
    }
    async getCurrentGame(): Promise<number | null> {
        await this.forceFetch()

        if (this.cache && isDetailedHost(this.cache) && this.cache.current_game != 0) {
            return this.cache.current_game
        } else {
            return null
        }
    }

    private async onClick(event: MouseEvent) {
        if (this.cache?.server_state == null) {
            this.onContextMenu(event)
        } else if (this.cache?.paired == "Paired") {
            this.divElement.dispatchEvent(new ComponentEvent("ml-hostopen", this))
        } else {
            await this.pair()
        }
    }

    private onContextMenu(event: MouseEvent) {
        const i = getTranslations(getCurrentLanguage()).host
        const elements = []

        if (this.cache?.server_state != null) {
            elements.push({
                name: i.showDetails,
                callback: this.showDetails.bind(this),
            })

            elements.push({
                name: i.open,
                callback: this.onClick.bind(this)
            })
        } else if (this.cache?.paired == "Paired") {
            elements.push({
                name: i.sendWakeUpPacket,
                callback: this.wakeUp.bind(this)
            })
        }

        elements.push({
            name: i.reload,
            callback: async () => this.forceFetch()
        })

        elements.push({
            name: i.editDevice,
            callback: this.editDevice.bind(this)
        })

        if (this.cache?.server_state != null && this.cache?.paired == "NotPaired") {
            elements.push({
                name: i.pair,
                callback: this.pair.bind(this)
            })
        }

        // Make private / global
        if (this.userCache?.role == "Admin") {
            if (this.cache?.owner == "Global") {
                elements.push({
                    name: i.makePrivate,
                    callback: this.makePrivate.bind(this),
                    classes: ["context-menu-element-red"]
                })
            } else if (this.cache?.owner == "ThisUser") {
                elements.push({
                    name: i.makeGlobal,
                    callback: this.makeGlobal.bind(this),
                    classes: ["context-menu-element-red"]
                })
            }
        }

        if (this.cache?.owner == "ThisUser" || this.userCache?.role == "Admin") {
            elements.push({
                name: i.removeHost,
                callback: this.remove.bind(this)
            })
        }

        setContextMenu(event, {
            elements
        })
    }

    private async showDetails() {
        const i = getTranslations(getCurrentLanguage()).host
        let host = this.cache
        if (!host || !isDetailedHost(host)) {
            host = await apiGetHost(this.api, {
                host_id: this.hostId,
            })
        }
        if (!host || !isDetailedHost(host)) {
            showNotification(i.failedToGetDetails(this.hostId))
            return
        }
        this.updateCache(host, this.userCache)

        await showMessage(i.details(host))
    }

    private async editDevice() {
        const customization = getDeviceCustomization(this.hostId)
        const modal = new EditDeviceModal(customization)
        const result = await showModal(modal)

        if (result !== null) {
            setDeviceCustomization(this.hostId, result)

            // Sync device customizations to server role (for all users, not just Admin)
            // This ensures settings are global and shared across devices
            if (this.role) {
                try {
                    const settings = getLocalStreamSettings(this.role.default_settings)
                    const raw = localStorage.getItem("mlDeviceCustomizations")
                    if (raw) {
                        settings.deviceCustomizations = JSON.parse(raw)
                    }
                    await apiPatchRole(this.api, {
                        id: this.role.id,
                        name: null,
                        ty: this.role.ty,
                        default_settings: settings,
                        permissions: null,
                    })
                    this.role.default_settings = settings
                } catch (err) {
                    // If server rejects (e.g. insufficient permissions), settings stay local only
                    console.warn("Failed to sync device customizations to server:", err)
                }
            }

            this.forceFetch()
        }
    }

    private async runSecretApi(urlTemplate: string | undefined) {
        if (!urlTemplate) {
            return
        }
        const hostName = this.cache?.name || ""
        const url = urlTemplate
            .replace(/{host_id}/g, String(this.hostId))
            .replace(/{name}/g, encodeURIComponent(hostName))
        try {
            const res = await fetch(url)
            const text = await res.text()
            let parsed: unknown
            try {
                parsed = JSON.parse(text)
            } catch (_err) {
                parsed = text
            }
            showNotification(`API Response: ${typeof parsed === "object" ? JSON.stringify(parsed) : parsed}`, "info")
            if (this.isCustomOnline !== "booting") {
                this.checkStatus()
            }
        } catch (err: any) {
            showNotification(`API Error: ${err?.message || err}`, "error")
            if (this.isCustomOnline !== "booting") {
                this.checkStatus()
            }
        }
    }

    addHostRemoveListener(listener: HostEventListener, options?: EventListenerOptions) {
        this.divElement.addEventListener("ml-hostremove", listener as any, options)
    }
    removeHostRemoveListener(listener: HostEventListener, options?: EventListenerOptions) {
        this.divElement.removeEventListener("ml-hostremove", listener as any, options)
    }

    addHostOpenListener(listener: HostEventListener, options?: EventListenerOptions) {
        this.divElement.addEventListener("ml-hostopen", listener as any, options)
    }
    removeHostOpenListener(listener: HostEventListener, options?: EventListenerOptions) {
        this.divElement.removeEventListener("ml-hostopen", listener as any, options)
    }

    private async makeGlobal() {
        await apiPatchHost(this.api, {
            host_id: this.hostId,
            change_owner: true,
            owner: null,
        })

        if (this.cache) {
            this.cache.owner = "Global"
        }
    }
    private async makePrivate() {
        const user = this.userCache ?? await apiGetUser(this.api)

        await apiPatchHost(this.api, {
            host_id: this.hostId,
            change_owner: true,
            owner: user.id,
        })

        if (this.cache) {
            this.cache.owner = "ThisUser"
        }
    }

    private async remove() {
        this.cleanupCustomStatus()
        await apiDeleteHost(this.api, {
            host_id: this.getHostId()
        })

        this.divElement.dispatchEvent(new ComponentEvent("ml-hostremove", this))
    }
    private async wakeUp() {
        const i = getTranslations(getCurrentLanguage()).host
        await apiWakeUp(this.api, {
            host_id: this.getHostId()
        })

        await showMessage(i.wakeUpSent)
    }
    private async pair() {
        const i = getTranslations(getCurrentLanguage()).host
        if (this.cache?.paired == "Paired") {
            await this.forceFetch()

            if (this.cache?.paired == "Paired") {
                showMessage(i.alreadyPaired)
                return
            }
        }

        const responseStream = await apiPostPair(this.api, {
            host_id: this.getHostId()
        })

        if (typeof responseStream.response == "string") {
            throw `failed to pair (stage 1): ${responseStream.response}`
        }

        const messageAbort = new AbortController()
        showMessage(i.pairPrompt(this.getCache()?.name ?? "", responseStream.response.Pin), { signal: messageAbort.signal })

        const resultResponse = await responseStream.next()
        messageAbort.abort()

        if (!resultResponse) {
            throw "missing stage 2 of pairing"
        } else if (typeof resultResponse == "string") {
            throw `failed to pair (stage 2): ${resultResponse}`
        }

        this.updateCache(resultResponse.Paired, null)
    }

    getHostId(): number {
        return this.hostId
    }

    getCache(): DetailedHost | UndetailedHost | null {
        return this.cache
    }

    updateCache(host: UndetailedHost | DetailedHost, user: DetailedUser | null) {
        const i = getTranslations(getCurrentLanguage()).host
        if (this.getHostId() != host.host_id) {
            showNotification(i.overwriteMismatch(this.getHostId(), host.host_id))
            return
        }

        if (this.cache == null) {
            this.cache = host
        } else {
            // if server_state == null it means this host is offline
            // -> updating cache means setting it to offline
            if (this.cache.server_state != null) {
                Object.assign(this.cache, host)
            } else {
                this.cache = host
            }
        }

        if (user) {
            this.userCache = user
        }

        // Update Elements
        const customization = getDeviceCustomization(this.hostId)
        this.nameElement.innerText = customization.displayName || this.cache.name

        if (customization.iconUrl) {
            this.imageElement.src = customization.iconUrl
        } else {
            this.imageElement.src = HOST_IMAGE
        }

        if (customization.info) {
            this.infoElement.innerText = customization.info
            this.infoElement.style.display = "block"
        } else {
            this.infoElement.innerText = ""
            this.infoElement.style.display = "none"
        }

        // Update custom status checking interval
        if (customization.statusApiUrl) {
            if (!this.statusInterval) {
                this.checkStatus()
                this.statusInterval = setInterval(() => this.checkStatus(), 30000)
            }
        } else {
            if (this.statusInterval) {
                clearInterval(this.statusInterval)
                clearTimeout(this.statusInterval)
                this.statusInterval = null
            }
            this.statusContainer.style.display = "none"
            this.stopUptimeTimer()
            this.isCustomOnline = undefined
        }

        // Show/hide F7 Toggle based on f7ApiUrl presence
        if (customization.f7ApiUrl) {
            this.f7Container.style.display = "flex"
        } else {
            this.f7Container.style.display = "none"
        }

        // Show/hide BIOS Toggle based on biosApiUrl presence
        if (customization.biosApiUrl) {
            this.biosContainer.style.display = "flex"
        } else {
            this.biosContainer.style.display = "none"
        }

        // Refresh buttons state
        this.updateButtons()

        if (this.cache.server_state == null) {
            this.imageOverlayElement.src = HOST_OVERLAY_NONE
        } else if (this.cache.paired != "Paired") {
            this.imageOverlayElement.src = HOST_OVERLAY_LOCK
        } else {
            this.imageOverlayElement.src = HOST_OVERLAY_NONE
        }
    }

    private cleanupCustomStatus() {
        if (this.statusInterval) {
            clearInterval(this.statusInterval)
            clearTimeout(this.statusInterval)
            this.statusInterval = null
        }
        this.stopUptimeTimer()
    }

    private startFastPolling(reason: "booting" | "shutdown") {
        if (this.statusInterval) {
            clearInterval(this.statusInterval)
            clearTimeout(this.statusInterval)
            this.statusInterval = null
        }
        const customization = getDeviceCustomization(this.hostId)
        if (!customization.statusApiUrl) return

        let attempts = 0
        const maxAttempts = reason === "booting" ? 40 : 15
        const delay = reason === "booting" ? 3000 : 2000

        if (reason === "booting") {
            this.isCustomOnline = "booting"
            this.statusIndicatorIcon.className = "host-status-custom-icon booting"
            this.statusUptimeClock.className = "host-status-custom-clock booting"
            this.statusUptimeClock.innerText = "Booting..."
            this.updateButtons()
        }

        const poll = async () => {
            attempts++
            await this.checkStatus()

            const currentOnline = this.isCustomOnline === true
            if (reason === "booting" && currentOnline) {
                this.statusUptimeClock.className = "host-status-custom-clock"
                this.statusInterval = setInterval(() => this.checkStatus(), 30000)
            } else if (reason === "shutdown" && !currentOnline) {
                this.statusInterval = setInterval(() => this.checkStatus(), 30000)
            } else if (attempts >= maxAttempts) {
                this.statusUptimeClock.className = "host-status-custom-clock"
                this.statusInterval = setInterval(() => this.checkStatus(), 30000)
            } else {
                this.statusInterval = setTimeout(poll, delay)
            }
        }

        this.statusInterval = setTimeout(poll, delay)
    }

    private formatDuration(totalSeconds: number): string {
        const h = Math.floor(totalSeconds / 3600)
        const m = Math.floor((totalSeconds % 3600) / 60)
        const s = totalSeconds % 60
        return [h, m, s].map(v => String(v).padStart(2, "0")).join(":")
    }

    private parseDuration(clockStr: string): number {
        if (!clockStr) return 0
        const parts = clockStr.split(":").map(Number)
        if (parts.length === 3) {
            return parts[0] * 3600 + parts[1] * 60 + parts[2]
        }
        return 0
    }

    private startUptimeTimer(initialClockStr: string) {
        this.stopUptimeTimer()
        let seconds = this.parseDuration(initialClockStr)
        this.statusUptimeClock.innerText = this.formatDuration(seconds)
        this.uptimeInterval = setInterval(() => {
            seconds++
            this.statusUptimeClock.innerText = this.formatDuration(seconds)
        }, 1000)
    }

    private stopUptimeTimer() {
        if (this.uptimeInterval) {
            clearInterval(this.uptimeInterval)
            this.uptimeInterval = null
        }
    }

    private updateButtons() {
        const isOnline = this.isCustomOnline !== undefined ? this.isCustomOnline : (this.cache != null && this.cache.server_state != null)
        const customization = getDeviceCustomization(this.hostId)
        const settings = getLocalStreamSettings(this.role ? this.role.default_settings : globalDefaultSettings())

        // Update Power button
        if (isOnline) {
            this.btnPower.innerHTML = `<svg class="btn-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10"/></svg> Power Off`
            this.btnPower.className = "host-action-btn shutdown-btn"
        } else {
            this.btnPower.innerHTML = `<svg class="btn-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10"/></svg> Power On`
            this.btnPower.className = "host-action-btn boot-btn"
        }

        // Force Power button
        this.btnForcePower.innerHTML = `<svg class="btn-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg> Force Power`

        const hasPowerUrl = customization.bootApiUrl || customization.shutdownApiUrl || settings.deviceStartApiUrl || settings.deviceForceShutdownApiUrl
        const hasForceUrl = customization.shutdownApiUrl || settings.deviceForceShutdownApiUrl

        this.btnPower.style.display = hasPowerUrl ? "inline-flex" : "none"
        this.btnForcePower.style.display = hasForceUrl ? "inline-flex" : "none"

        if (hasPowerUrl || hasForceUrl) {
            this.btnContainer.style.display = "flex"
        } else {
            this.btnContainer.style.display = "none"
        }
    }

    private async checkStatus() {
        const customization = getDeviceCustomization(this.hostId)
        if (!customization.statusApiUrl) {
            this.statusContainer.style.display = "none"
            this.stopUptimeTimer()
            this.isCustomOnline = undefined
            this.updateButtons()
            return
        }
        this.statusContainer.style.display = "flex"
        if (this.isCustomOnline === undefined) {
            this.statusIndicatorIcon.className = "host-status-custom-icon offline"
            this.statusUptimeClock.innerText = "Offline"
        }
        try {
            const res = await fetch(customization.statusApiUrl)
            const text = await res.text()
            console.log(`Moonlight Status API raw response for host ${this.hostId}:`, text)

            let data: any
            try {
                data = JSON.parse(text)
            } catch (_e) {
                data = text
            }

            const parseBool = (val: unknown): boolean => {
                if (val === undefined || val === null) return false
                if (typeof val === "boolean") return val
                if (typeof val === "number") return val !== 0
                if (typeof val === "string") {
                    const s = val.trim().toLowerCase()
                    return s === "true" || s === "1" || s === "on" || s === "yes" || s === "enabled" || s === "online"
                }
                return !!val
            }

            let isOnline = false
            let uptimeClock: unknown = null

            if (data && typeof data === "object") {
                const getVal = (obj: Record<string, unknown>, keys: string[]) => {
                    for (const k of keys) {
                        if (obj[k] !== undefined) return obj[k]
                        const lowerK = k.toLowerCase()
                        for (const actualKey in obj) {
                            if (actualKey.toLowerCase() === lowerK) {
                                return obj[actualKey]
                            }
                        }
                    }
                    return undefined
                }

                isOnline = parseBool(getVal(data, ["pc_online", "pcOnline", "online"]))
                const f7Val = getVal(data, ["f7_enabled", "f7Enabled"])
                if (f7Val !== undefined) {
                    const f7Enabled = parseBool(f7Val)
                    this.lastF7State = f7Enabled
                    this.f7Toggle.checked = f7Enabled
                }
                const biosVal = getVal(data, ["bios_enabled", "biosEnabled", "bios_on_boot", "biosOnBoot"])
                if (biosVal !== undefined) {
                    const biosEnabled = parseBool(biosVal)
                    this.lastBiosState = biosEnabled
                    this.biosToggle.checked = biosEnabled
                }
                uptimeClock = getVal(data, ["pc_uptime_clock", "pcUptimeClock", "uptime_clock", "uptime"])
            } else if (typeof data === "string") {
                isOnline = parseBool(data)
            }

            if (isOnline) {
                this.isCustomOnline = true
                this.statusIndicatorIcon.className = "host-status-custom-icon online"
                this.statusUptimeClock.className = "host-status-custom-clock"
                if (uptimeClock) {
                    this.startUptimeTimer(String(uptimeClock))
                } else {
                    this.stopUptimeTimer()
                    this.statusUptimeClock.innerText = "Online"
                }
                this.updateButtons()
            } else {
                if (this.isCustomOnline !== "booting") {
                    this.isCustomOnline = false
                    this.statusIndicatorIcon.className = "host-status-custom-icon offline"
                    this.statusUptimeClock.className = "host-status-custom-clock"
                    this.stopUptimeTimer()
                    this.statusUptimeClock.innerText = "Offline"
                    this.updateButtons()
                }
            }
        } catch (err) {
            console.error(`Moonlight Status check failed for host ${this.hostId}. If this is a network/fetch error, please check if CORS is enabled on your API server. Error:`, err)
            if (this.isCustomOnline !== "booting") {
                this.isCustomOnline = false
                this.statusIndicatorIcon.className = "host-status-custom-icon offline"
                this.statusUptimeClock.className = "host-status-custom-clock"
                this.stopUptimeTimer()
                this.statusUptimeClock.innerText = "Offline"
                this.updateButtons()
            }
        }
    }

    mount(parent: HTMLElement): void {
        parent.appendChild(this.divElement)
        // Start status checks on mount
        const customization = getDeviceCustomization(this.hostId)
        if (customization.statusApiUrl && !this.statusInterval) {
            this.checkStatus()
            this.statusInterval = setInterval(() => this.checkStatus(), 30000)
        }
    }
    unmount(parent: HTMLElement): void {
        this.cleanupCustomStatus()
        parent.removeChild(this.divElement)
    }
}
