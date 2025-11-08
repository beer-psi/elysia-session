export interface Serializer {
    parse(text: string): any;
    stringify(value: any): string;
}
