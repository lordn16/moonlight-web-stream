import "./polyfill/index"
import { Api, getApi, apiPostHost, FetchError, apiLogout, apiGetUser, tryLogin, apiGetHost, apiGetRole, apiPatchRole } from "./api"
import { AddHostModal } from "./component/host/add_modal"
import { HostList } from "./component/host/list"
import { mergeServerDeviceCustomizations } from "./component/host/device_customization"
import { Component, ComponentEvent } from "./component/index"
import { showNotification } from "./component/notification"
import { showMessage, showModal } from "./component/modal/index"
import { setContextMenu } from "./component/context_menu"
import { GameList } from "./component/game/list"
import { Host } from "./component/host/index"
import { App, DetailedRole, DetailedUser } from "./api_bindings"
import { getLocalStreamSettings, globalDefaultSettings, setLocalStreamSettings, StreamSettingsComponent } from "./component/settings_menu"
import { adoptRoleDefaultLanguage, getCurrentLanguage, getTranslations } from "./i18n"
import { setTouchContextMenuEnabled } from "./polyfill/ios_right_click"
import { buildUrl } from "./config_"
import { setStyle as setPageStyle } from "./styles/index"
import { applyAppearanceSettings } from "./styles/appearance"

// TODO: look at this? https://developer.mozilla.org/en-US/docs/Web/API/Web_components

let I = getTranslations(getCurrentLanguage())

async function startApp() {
    setTouchContextMenuEnabled(true)

    const api = await getApi()

    const bootstrapRole = await apiGetRole(api, { id: null })
    adoptRoleDefaultLanguage(bootstrapRole.role.default_settings)
    I = getTranslations(getCurrentLanguage())

    const rootElement = document.getElementById("root")
    if (rootElement == null) {
        showNotification(I.index.rootNotFound, "error")
        return
    }

    let lastAppState: AppState | null = null
    if (sessionStorage) {
        const lastStateText = sessionStorage.getItem("mlState")
        if (lastStateText) {
            lastAppState = JSON.parse(lastStateText)
        }
    }

    const app = new MainApp(api, bootstrapRole.role)
    app.mount(rootElement)

    window.addEventListener("popstate", event => {
        app.setAppState(event.state, false)
    })

    app.forceFetch()

    if (lastAppState) {
        app.setAppState(lastAppState)
    }
}

startApp()

type DisplayStates = "hosts" | "games" | "settings"

type AppState = { display: DisplayStates, hostId?: number }
function setAppState(state: AppState, pushHistory: boolean) {
    if (pushHistory) {
        history.pushState(state, "")
    }

    if (sessionStorage) {
        sessionStorage.setItem("mlState", JSON.stringify(state))
    }
}
function backAppState() {
    history.back()
}

class MainApp implements Component {
    private api: Api
    private user: DetailedUser | null = null
    private role: DetailedRole | null = null

    private divElement = document.createElement("div")

    // Top Line
    private topLine = document.createElement("div")

    private moonlightTextElement = document.createElement("h1")

    private topLineActions = document.createElement("div")
    private logoutButton = document.createElement("button")
    // This is for the default user
    private loginButton = document.createElement("button")
    private adminButton = document.createElement("button")

    // Actions
    private backButton: HTMLButtonElement = document.createElement("button")

    private hostAddButton: HTMLButtonElement = document.createElement("button")
    private settingsButton: HTMLButtonElement = document.createElement("button")
    private saveRoleDefaultsButton: HTMLButtonElement = document.createElement("button")

    // Different submenus
    private currentDisplay: DisplayStates | null = null

    private hostList: HostList
    private gameList: GameList | null = null
    private settings: StreamSettingsComponent | null = null

    constructor(api: Api, bootstrapRole: DetailedRole) {
        this.api = api
        this.role = bootstrapRole

        // Top Line
        this.topLine.classList.add("top-line")

        this.moonlightTextElement.innerHTML = '<a href="https://pc.lordn.eu" class="title-home-link">pc.lordn<span class="eu-title-suffix">.eu</span> <span class="app-title-separator">|</span> Moonlight</a>'
        this.topLine.appendChild(this.moonlightTextElement)

        this.topLine.appendChild(this.topLineActions)
        this.topLineActions.classList.add("top-line-actions")

        this.logoutButton.addEventListener("click", async () => {
            await apiLogout(this.api)
            window.location.reload()
        })
        this.logoutButton.classList.add("logout-button")
        this.logoutButton.title = "Sign Out"

        this.loginButton.addEventListener("click", async () => {
            const success = await tryLogin()
            if (success) {
                window.location.reload()
            }
        })
        this.loginButton.classList.add("login-button")
        this.loginButton.title = "Sign In"

        this.adminButton.addEventListener("click", async () => {
            window.location.href = buildUrl("/admin.html")
        })
        this.adminButton.classList.add("admin-button")
        this.adminButton.title = "Admin"

        // Back button
        this.backButton.innerText = I.index.back
        this.backButton.classList.add("button-fit-content")
        this.backButton.addEventListener("click", backAppState)
        this.backButton.dataset.variant = "back-button"
        this.backButton.title = "Back"

        // Host add button
        this.hostAddButton.classList.add("host-add")
        this.hostAddButton.title = "Add Device"
        this.hostAddButton.addEventListener("click", this.addHost.bind(this))

        // Host list
        this.hostList = new HostList(api, bootstrapRole)
        this.hostList.addHostOpenListener(this.onHostOpen.bind(this))

        // Settings Button
        this.settingsButton.classList.add("open-settings")
        this.settingsButton.title = "Settings"
        this.settingsButton.addEventListener("click", () => this.setCurrentDisplay("settings"))

        this.saveRoleDefaultsButton.innerText = I.settings.saveRoleDefaults
        this.saveRoleDefaultsButton.classList.add("button-fit-content")
        this.saveRoleDefaultsButton.addEventListener("click", this.onSaveRoleDefaults.bind(this))
        this.saveRoleDefaultsButton.dataset.variant = "save-button"
        this.saveRoleDefaultsButton.title = "Save Defaults"

        // Settings
        const mergedSettings = getLocalStreamSettings(bootstrapRole.default_settings)
        if (mergedSettings.deviceCustomizations) {
            mergeServerDeviceCustomizations(mergedSettings.deviceCustomizations)
        }
        setPageStyle(mergedSettings.pageStyle)
        applyAppearanceSettings(mergedSettings)

        this.settings = new StreamSettingsComponent(
            bootstrapRole.permissions,
            mergedSettings
        )
        this.settings.addChangeListener(this.onSettingsChange.bind(this))
        this.divElement.addEventListener("close-settings", () => this.setCurrentDisplay("hosts"))

        // Append default elements
        this.divElement.appendChild(this.topLine)

        this.setCurrentDisplay("hosts")

        // Context Menu
        document.body.addEventListener("contextmenu", this.onContextMenu.bind(this), { passive: false })
    }

    setAppState(state: AppState, pushIntoHistory?: boolean) {
        if (state.display == "hosts") {
            this.setCurrentDisplay("hosts", null, pushIntoHistory)
        } else if (state.display == "games" && state.hostId != null) {
            this.setCurrentDisplay("games", { hostId: state.hostId }, pushIntoHistory)
        } else if (state.display == "settings") {
            this.setCurrentDisplay("settings", null, pushIntoHistory)
        }
    }

    private async addHost() {
        const modal = new AddHostModal()

        let host = await showModal(modal)

        if (host) {
            let newHost
            try {
                newHost = await apiPostHost(this.api, host)
            } catch (e) {
                if (e instanceof FetchError) {
                    const response = e.getResponse()
                    if (response && response.status == 404) {
                        showNotification(I.index.addHostUnreachable(host.address))
                        return
                    }
                }
                throw e
            }

            this.hostList.insertList(newHost.host_id, newHost)
        }
    }

    private onContextMenu(event: MouseEvent) {
        if (this.currentDisplay == "hosts" || this.currentDisplay == "games") {
            const elements = [
                {
                    name: I.index.reload,
                    callback: this.forceFetch.bind(this)
                }
            ]

            setContextMenu(event, {
                elements
            })
        }
    }

    private async onHostOpen(event: ComponentEvent<Host>) {
        const hostId = event.component.getHostId()

        this.setCurrentDisplay("games", { hostId })
    }

    private onSettingsChange() {
        if (!this.settings) {
            showNotification(I.index.saveSettingsFailed)
            return
        }

        const previousLanguage = getLocalStreamSettings(globalDefaultSettings()).language
        const newSettings = this.settings.getStreamSettings()

        // store settings in localStorage
        setLocalStreamSettings(newSettings)
        // apply style
        setPageStyle(newSettings.pageStyle)
        // apply background image
        applyAppearanceSettings(newSettings)

        if (previousLanguage !== newSettings.language) {
            window.location.reload()
        }
    }

    private async onSaveRoleDefaults() {
        if (!this.settings || !this.role || this.user?.role !== "Admin") {
            showNotification(I.settings.saveRoleDefaultsFailed)
            return
        }

        this.saveRoleDefaultsButton.disabled = true

        try {
            const newSettings = this.settings.getStreamSettings()
            await apiPatchRole(this.api, {
                id: this.role.id,
                name: null,
                ty: this.role.ty,
                default_settings: newSettings,
                permissions: null,
            })

            this.role = {
                ...this.role,
                default_settings: newSettings,
            }

            await showMessage(I.settings.saveRoleDefaultsSuccess)
        } catch {
            showNotification(I.settings.saveRoleDefaultsFailed)
        } finally {
            this.saveRoleDefaultsButton.disabled = false
        }
    }

    private setCurrentDisplay(display: "hosts",
        extraInfo?: null,
        pushIntoHistory?: boolean
    ): void
    private setCurrentDisplay(
        display: "games",
        extraInfo?: {
            hostId?: number | null,
            hostCache?: Array<App>
        },
        pushIntoHistory?: boolean
    ): void
    private setCurrentDisplay(display: "settings", extraInfo?: null, pushIntoHistory?: boolean): void

    private setCurrentDisplay(
        display: "hosts" | "games" | "settings",
        extraInfo?: {
            hostId?: number | null,
            hostCache?: Array<App>
        } | null,
        pushIntoHistory_?: boolean
    ) {
        const pushIntoHistory = pushIntoHistory_ === undefined ? true : pushIntoHistory_

        if (display == "games" && extraInfo?.hostId == null) {
            // invalid input state
            throw "invalid display state was requested"
        }

        // Check if we need to change
        if (this.currentDisplay == display) {
            if (this.currentDisplay == "games" && this.gameList?.getHostId() != extraInfo?.hostId) {
                // fall through
            } else {
                return
            }
        }

        // Unmount the current display
        if (this.currentDisplay == "hosts") {
            this.hostList.unmount(this.divElement)
        } else if (this.currentDisplay == "games") {
            this.gameList?.unmount(this.divElement)
        } else if (this.currentDisplay == "settings") {
            this.settings?.unmount(this.divElement)
        }

        // Mount the new display
        if (display == "hosts") {
            this.hostList.mount(this.divElement)

            setAppState({ display: "hosts" }, pushIntoHistory)
        } else if (display == "games" && extraInfo?.hostId != null) {
            if (this.gameList?.getHostId() != extraInfo?.hostId) {
                this.gameList = new GameList(this.api, extraInfo?.hostId, extraInfo?.hostCache ?? null)
                this.gameList.addForceReloadListener(this.forceFetch.bind(this))
            }

            this.gameList.mount(this.divElement)

            this.refreshGameListActiveGame()

            setAppState({ display: "games", hostId: this.gameList?.getHostId() }, pushIntoHistory)
        } else if (display == "settings") {
            this.settings?.mount(this.divElement)

            setAppState({ display: "settings" }, pushIntoHistory)
        }

        this.currentDisplay = display
        this.updateTopbarActions()
    }

    async forceFetch() {
        const promiseUser = this.refreshUserRole()
        const promiseRoles = this.refreshUserPermissions()

        await Promise.all([
            this.hostList.forceFetch(),
            this.gameList?.forceFetch()
        ])

        if (this.currentDisplay == "games"
            && this.gameList
            && !this.hostList.getHost(this.gameList.getHostId())) {
            // The newly fetched list doesn't contain the hosts game view we're in -> go to hosts
            this.setCurrentDisplay("hosts")
        }

        await Promise.all([
            promiseUser,
            promiseRoles,
            this.refreshGameListActiveGame()
        ])
    }

    private async refreshUserRole() {
        this.user = await apiGetUser(this.api)
        this.updateTopbarActions()
    }

    private updateTopbarActions() {
        this.topLineActions.innerHTML = ""

        if (this.currentDisplay === "hosts") {
            // 1. Settings
            this.topLineActions.appendChild(this.settingsButton)
            // 2. Sign In / Sign Out
            if (this.user) {
                if (this.user.is_default_user) {
                    this.topLineActions.appendChild(this.loginButton)
                } else {
                    this.topLineActions.appendChild(this.logoutButton)
                }
                // 3. Admin (if role is Admin)
                if (this.user.role === "Admin") {
                    this.topLineActions.appendChild(this.adminButton)
                }
            }
            // 4. Add Device
            this.topLineActions.appendChild(this.hostAddButton)
        } else if (this.currentDisplay === "games") {
            // 1. Back button
            this.topLineActions.appendChild(this.backButton)
            // 2. Sign In / Sign Out
            if (this.user) {
                if (this.user.is_default_user) {
                    this.topLineActions.appendChild(this.loginButton)
                } else {
                    this.topLineActions.appendChild(this.logoutButton)
                }
                // 3. Admin (if role is Admin)
                if (this.user.role === "Admin") {
                    this.topLineActions.appendChild(this.adminButton)
                }
            }
        } else if (this.currentDisplay === "settings") {
            // 1. Back button
            this.topLineActions.appendChild(this.backButton)
            // 2. Sign In / Sign Out
            if (this.user) {
                if (this.user.is_default_user) {
                    this.topLineActions.appendChild(this.loginButton)
                } else {
                    this.topLineActions.appendChild(this.logoutButton)
                }
                // 3. Admin (if role is Admin)
                if (this.user.role === "Admin") {
                    this.topLineActions.appendChild(this.adminButton)
                    // 4. Save Defaults (if role is Admin)
                    this.topLineActions.appendChild(this.saveRoleDefaultsButton)
                }
            }
        }
    }

    private async refreshUserPermissions() {
        const response = await apiGetRole(this.api, { id: null })
        this.role = response.role

        // Propagate updated role to all Host components so they can sync customizations
        this.hostList.updateRole(this.role)

        // Pull device customizations from server into local storage
        if (this.role.default_settings && this.role.default_settings.deviceCustomizations) {
            mergeServerDeviceCustomizations(this.role.default_settings.deviceCustomizations)
        }

        if (this.role.permissions.allow_add_hosts) {
            this.hostAddButton.disabled = false
        } else {
            this.hostAddButton.disabled = true
        }
    }

    private async refreshGameListActiveGame() {
        const gameList = this.gameList
        const hostId = gameList?.getHostId()
        if (hostId == null) {
            return
        }

        const host = this.hostList.getHost(hostId)

        let currentGame = null
        if (host != null) {
            currentGame = await host.getCurrentGame()
        } else {
            const host = await apiGetHost(this.api, { host_id: hostId })
            if (host.current_game != 0) {
                currentGame = host.current_game
            }
        }

        if (currentGame != null) {
            gameList?.setActiveGame(currentGame)
        } else {
            gameList?.setActiveGame(null)
        }
    }

    mount(parent: HTMLElement): void {
        parent.appendChild(this.divElement)
    }
    unmount(parent: HTMLElement): void {
        parent.removeChild(this.divElement)
    }
}
