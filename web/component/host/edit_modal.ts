import { getCurrentLanguage, getTranslations } from "../../i18n"
import { InputComponent } from "../input"
import { FormModal } from "../modal/form"
import { DeviceCustomization } from "./device_customization"

export class EditDeviceModal extends FormModal<DeviceCustomization> {
    private initialValues: DeviceCustomization
    private header: HTMLHeadingElement = document.createElement("h2")
    private displayName: InputComponent
    private iconUrl: InputComponent
    private info: InputComponent
    private statusApiUrl: InputComponent
    private bootApiUrl: InputComponent
    private shutdownApiUrl: InputComponent
    private f7ApiUrl: InputComponent
    private biosApiUrl: InputComponent

    constructor(initialValues: DeviceCustomization) {
        super()
        this.initialValues = initialValues

        const i = getTranslations(getCurrentLanguage()).host
        this.header.innerText = i.editDeviceHeader

        this.displayName = new InputComponent("displayName", "text", i.displayName, {
            value: initialValues.displayName || ""
        })
        this.iconUrl = new InputComponent("iconUrl", "text", i.iconUrl, {
            value: initialValues.iconUrl || "",
            placeholer: i.iconUrlHelp
        })
        this.info = new InputComponent("info", "text", i.info, {
            value: initialValues.info || ""
        })
        this.statusApiUrl = new InputComponent("statusApiUrl", "text", i.statusApiUrl || "Status API URL", {
            value: initialValues.statusApiUrl || "",
            placeholer: i.statusApiUrlHelp || "URL to check online/offline and uptime status"
        })
        this.bootApiUrl = new InputComponent("bootApiUrl", "text", i.bootApiUrl || "Boot API URL", {
            value: initialValues.bootApiUrl || "",
            placeholer: i.bootApiUrlHelp || "URL to trigger boot/power state"
        })
        this.shutdownApiUrl = new InputComponent("shutdownApiUrl", "text", i.shutdownApiUrl || "Force Off API URL", {
            value: initialValues.shutdownApiUrl || "",
            placeholer: i.shutdownApiUrlHelp || "URL to force shutdown"
        })
        this.f7ApiUrl = new InputComponent("f7ApiUrl", "text", i.f7ApiUrl || "F7 Toggle API URL", {
            value: initialValues.f7ApiUrl || "",
            placeholer: i.f7ApiUrlHelp || "URL template (supports {enabled} and {state})"
        })
        this.biosApiUrl = new InputComponent("biosApiUrl", "text", i.biosApiUrl || "BIOS Toggle API URL", {
            value: initialValues.biosApiUrl || "",
            placeholer: i.biosApiUrlHelp || "URL template (supports {enabled} and {state}) to open BIOS"
        })
    }

    reset(): void {
        this.displayName.setValue(this.initialValues.displayName ?? "")
        this.iconUrl.setValue(this.initialValues.iconUrl ?? "")
        this.info.setValue(this.initialValues.info ?? "")
        this.statusApiUrl.setValue(this.initialValues.statusApiUrl ?? "")
        this.bootApiUrl.setValue(this.initialValues.bootApiUrl ?? "")
        this.shutdownApiUrl.setValue(this.initialValues.shutdownApiUrl ?? "")
        this.f7ApiUrl.setValue(this.initialValues.f7ApiUrl ?? "")
        this.biosApiUrl.setValue(this.initialValues.biosApiUrl ?? "")
    }

    submit(): DeviceCustomization | null {
        return {
            displayName: this.displayName.getValue(),
            iconUrl: this.iconUrl.getValue(),
            info: this.info.getValue(),
            statusApiUrl: this.statusApiUrl.getValue(),
            bootApiUrl: this.bootApiUrl.getValue(),
            shutdownApiUrl: this.shutdownApiUrl.getValue(),
            f7ApiUrl: this.f7ApiUrl.getValue(),
            biosApiUrl: this.biosApiUrl.getValue(),
        }
    }

    mountForm(form: HTMLFormElement): void {
        form.appendChild(this.header)
        this.displayName.mount(form)
        this.iconUrl.mount(form)
        this.info.mount(form)
        this.statusApiUrl.mount(form)
        this.bootApiUrl.mount(form)
        this.shutdownApiUrl.mount(form)
        this.f7ApiUrl.mount(form)
        this.biosApiUrl.mount(form)
    }
}
